import { setTimeout as sleep } from "node:timers/promises";
import { inflateRawSync } from "node:zlib";

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const LOCAL_HEADER_SIZE = 30;
// The end record is 22 bytes plus a comment of up to 64 KiB.
const TAIL_SIZE = 22 + 0xffff;
const STORED = 0;
const DEFLATED = 8;

export interface IZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  headerOffset: number;
}

const ATTEMPTS = 4;

async function fetchRangeOnce(url: string, start: number, end: number) {
  const response = await fetch(url, {
    headers: { Range: `bytes=${start}-${end}` },
    signal: AbortSignal.timeout(120_000),
  });

  if (response.status !== 206) {
    await response.body?.cancel();
    throw new Error(`${url} answered ${response.status} to a range request`);
  }

  return Buffer.from(await response.arrayBuffer());
}

// Thousands of requests per replay, so a passing 429, 5xx or timeout is retried instead of stopping it.
async function fetchRange(url: string, start: number, end: number) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fetchRangeOnce(url, start, end);
    } catch (error) {
      if (attempt === ATTEMPTS) {
        throw error;
      }

      await sleep(2 ** attempt * 1000);
    }
  }
}

function findEndRecord(tail: Buffer): number {
  for (let at = tail.length - 22; at >= 0; at--) {
    if (tail.readUInt32LE(at) === END_OF_DIRECTORY) {
      return at;
    }
  }

  throw new Error("no ZIP end record");
}

function parseDirectory(directory: Buffer, count: number): IZipEntry[] {
  const entries: IZipEntry[] = [];
  let at = 0;

  for (let index = 0; index < count; index++) {
    if (directory.readUInt32LE(at) !== DIRECTORY_ENTRY) {
      throw new Error("broken ZIP directory");
    }

    const nameLength = directory.readUInt16LE(at + 28);
    const extraLength = directory.readUInt16LE(at + 30);
    const commentLength = directory.readUInt16LE(at + 32);

    entries.push({
      name: directory.toString("utf8", at + 46, at + 46 + nameLength),
      method: directory.readUInt16LE(at + 10),
      compressedSize: directory.readUInt32LE(at + 20),
      headerOffset: directory.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

// The archive's file list, from its last bytes and its directory, without downloading the rest.
export async function listRemoteZip(
  url: string,
  size: number,
): Promise<IZipEntry[]> {
  const tailStart = Math.max(0, size - TAIL_SIZE);
  const tail = await fetchRange(url, tailStart, size - 1);
  const end = findEndRecord(tail);
  const count = tail.readUInt16LE(end + 10);
  const directorySize = tail.readUInt32LE(end + 12);
  const directoryOffset = tail.readUInt32LE(end + 16);

  // Zip64 marks these fields with all ones; the daily archives stay far below 4 GB.
  if (directoryOffset === 0xffffffff || count === 0xffff) {
    throw new Error("Zip64 archives are not supported");
  }

  const directory = await fetchRange(
    url,
    directoryOffset,
    directoryOffset + directorySize - 1,
  );

  return parseDirectory(directory, count);
}

export async function readRemoteZipEntry(
  url: string,
  entry: IZipEntry,
): Promise<Buffer> {
  const header = await fetchRange(
    url,
    entry.headerOffset,
    entry.headerOffset + LOCAL_HEADER_SIZE - 1,
  );

  if (header.readUInt32LE(0) !== LOCAL_HEADER) {
    throw new Error(`broken ZIP entry ${entry.name}`);
  }

  // The local header's name and extra field can differ in length from the directory's.
  const dataStart =
    entry.headerOffset +
    LOCAL_HEADER_SIZE +
    header.readUInt16LE(26) +
    header.readUInt16LE(28);

  if (entry.compressedSize === 0) {
    return Buffer.alloc(0);
  }

  const data = await fetchRange(
    url,
    dataStart,
    dataStart + entry.compressedSize - 1,
  );

  if (entry.method === STORED) {
    return data;
  }

  if (entry.method === DEFLATED) {
    return inflateRawSync(data);
  }

  throw new Error(`${entry.name} uses ZIP method ${entry.method}`);
}
