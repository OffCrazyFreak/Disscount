import { createWriteStream } from "node:fs";
import { rm, stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { setTimeout as sleep } from "node:timers/promises";
import type { ReadableStream } from "node:stream/web";

import { log } from "../log.js";

import type { ArchiveVersion } from "./list.js";

const ATTEMPTS = 5;

export interface IDownloadedArchive {
  path: string;
  etag: string | null;
}

interface IDownloadState {
  etag: string | null;
}

// Not worth retrying: the archive was republished since the list was read, and the next run sees the new version.
class ArchiveChangedError extends Error {}

async function sizeOnDisk(path: string): Promise<number> {
  try {
    return (await stat(path)).size;
  } catch {
    return 0;
  }
}

function resumeHeaders(have: number, state: IDownloadState) {
  if (have === 0 || !state.etag) {
    return {};
  }

  // If-Range: a republished archive comes back whole instead of as the rest of the old one.
  return { Range: `bytes=${have}-`, "If-Range": state.etag };
}

async function attempt(
  version: ArchiveVersion,
  path: string,
  state: IDownloadState,
) {
  const have = await sizeOnDisk(path);

  // A transfer can drop after its last byte; asking for the rest of a complete file answers 416.
  if (have === version.size && state.etag) {
    return;
  }

  const response = await fetch(version.url, {
    headers: resumeHeaders(have, state),
    signal: AbortSignal.timeout(15 * 60_000),
  });

  if (response.status !== 200 && response.status !== 206) {
    // Only 416 says the partial file no longer fits the archive; a 429 or 5xx keeps it for the next resume.
    if (response.status === 416) await rm(path, { force: true });
    throw new Error(`archive download answered ${response.status}`);
  }

  if (!response.body) {
    throw new Error("archive download had no body");
  }

  // Kept before the body streams, so a transfer that drops midway can resume.
  state.etag = response.headers.get("etag");

  const body = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
  const flags = response.status === 206 ? "a" : "w";

  await pipeline(body, createWriteStream(path, { flags }));
}

async function download(
  version: ArchiveVersion,
  path: string,
  state: IDownloadState,
) {
  await attempt(version, path, state);

  const size = await sizeOnDisk(path);

  if (size !== version.size) {
    await rm(path, { force: true });
    throw new ArchiveChangedError(
      `downloaded ${size} bytes, the list says ${version.size}`,
    );
  }
}

export async function downloadArchive(
  version: ArchiveVersion,
  path: string,
): Promise<IDownloadedArchive> {
  const state: IDownloadState = { etag: null };

  for (let tries = 1; ; tries++) {
    try {
      await download(version, path, state);

      return { path, etag: state.etag };
    } catch (error) {
      if (error instanceof ArchiveChangedError || tries >= ATTEMPTS) {
        throw error;
      }

      log.warn("archive download failed, retrying", {
        date: version.date,
        attempt: tries,
        error: String(error),
      });
      await sleep(5_000 * 2 ** (tries - 1));
    }
  }
}
