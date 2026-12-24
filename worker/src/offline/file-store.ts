import { createHash } from "node:crypto";
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, brotliDecompress, constants } from "node:zlib";

import { PRICES_FORM } from "./format/encode-prices.js";
import type { FileEntry, IManifest } from "./manifest.js";

const compress = promisify(brotliCompress);
const decompress = promisify(brotliDecompress);

// Named by the form of the files, so a phone with an older app keeps getting the ones it can read.
const MANIFEST = `manifest-${PRICES_FORM}.json`;
const HISTORY = "history";
const NAME_LENGTH = 22;
const PART = ".part";

// Level 11 takes twice as long for files 0.4% smaller (measured on six squares, 2026-12-24).
const QUALITY = 10;

// A change nearly as large as the file is not worth a second way to get it.
const WORTH_BELOW = 0.7;

// 24 saves 1.6% of the largest file for nearly three times the memory.
const WINDOW_BITS = 22;

// A week of files takes about 0.5 GB, so this only stops something that went wrong.
const LIMIT_BYTES = 1_000_000_000;

// Changes are written for phones this many days behind too.
const KEPT_FOR_MS = 7 * 24 * 60 * 60 * 1000;

// Written aside first, so nobody is ever served half a file.
export async function replaceFile(path: string, content: Uint8Array | string) {
  await writeFile(`${path}${PART}`, content);
  await rename(`${path}${PART}`, path);
}

function pack(content: Uint8Array): Promise<Buffer> {
  return compress(content, {
    params: {
      [constants.BROTLI_PARAM_QUALITY]: QUALITY,
      [constants.BROTLI_PARAM_LGWIN]: WINDOW_BITS,
      [constants.BROTLI_PARAM_SIZE_HINT]: content.length,
    },
  });
}

async function sizeOf(path: string): Promise<number | null> {
  return stat(path).then(
    (info) => info.size,
    () => null,
  );
}

/** Saves a file under the hash of its unpacked content, so the phone can check it and it never needs a new download. */
export async function saveFile(
  dir: string,
  content: Uint8Array,
): Promise<FileEntry> {
  const name = createHash("sha256")
    .update(content)
    .digest("base64url")
    .slice(0, NAME_LENGTH);
  const path = join(dir, name);
  const saved = await sizeOf(path);

  if (saved !== null) return [name, saved];

  const packed = await pack(content);

  await replaceFile(path, packed);

  return [name, packed.length];
}

/** Named after both files, so a phone finds the change it needs from the file it holds. */
export async function saveChange(
  dir: string,
  from: string,
  [to, bytes]: FileEntry,
  patch: Uint8Array,
) {
  const packed = await pack(patch);

  if (packed.length < bytes * WORTH_BELOW) {
    await replaceFile(join(dir, `${to}.${from}`), packed);
  }
}

/** A saved file's content, null when it is gone. */
export async function openFile(
  dir: string,
  name: string,
): Promise<Uint8Array | null> {
  const packed = await readFile(join(dir, name)).catch(() => null);

  return packed && decompress(packed);
}

export async function readManifest(dir: string): Promise<IManifest | null> {
  const text = await readFile(join(dir, MANIFEST), "utf8").catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    },
  );

  return text === null ? null : (JSON.parse(text) as IManifest);
}

/** Last of all, once every file it names is in place. */
export async function publishManifest(dir: string, manifest: IManifest) {
  const text = JSON.stringify(manifest);

  await mkdir(join(dir, HISTORY), { recursive: true });
  await replaceFile(
    join(dir, HISTORY, `${Date.parse(manifest.writtenAt)}.json`),
    text,
  );
  await replaceFile(join(dir, MANIFEST), text);
}

function filesOf({ names, squares }: IManifest): string[] {
  return [
    names.shared,
    names.recent,
    ...Object.values(squares).flatMap((square) => [
      square.prices,
      square.names,
    ]),
  ].flatMap((entry) => (entry ? [entry[0]] : []));
}

/** The manifests of the last week, whose files phones may still hold. */
export async function readKeptManifests(dir: string): Promise<IManifest[]> {
  const names = await readdir(join(dir, HISTORY)).catch(() => []);

  return Promise.all(
    names
      .filter((name) => !name.endsWith(PART))
      .map(
        async (name) =>
          JSON.parse(
            await readFile(join(dir, HISTORY, name), "utf8"),
          ) as IManifest,
      ),
  );
}

/** Drops files no manifest of the last week names, and changes that do not lead to a published file. */
export async function removeOldFiles(dir: string, now: Date) {
  const published = await readManifest(dir);
  // Whatever its age, since phones download from it until the next one is ready.
  const current = new Set(published ? filesOf(published) : []);
  const kept = new Set(current);

  await mkdir(join(dir, HISTORY), { recursive: true });

  for (const name of await readdir(join(dir, HISTORY))) {
    const path = join(dir, HISTORY, name);
    const isHalfWritten = name.endsWith(PART);

    if (
      isHalfWritten ||
      now.getTime() - Number.parseInt(name, 10) > KEPT_FOR_MS
    ) {
      await rm(path);
    }
  }

  for (const manifest of await readKeptManifests(dir)) {
    filesOf(manifest).forEach((file) => kept.add(file));
  }

  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const [to, from] = entry.name.split(".") as [string, string?];
    const isAbandoned =
      entry.name.endsWith(PART) ||
      (to.length === NAME_LENGTH && !(from ? current : kept).has(to));

    if (entry.isFile() && isAbandoned) {
      await rm(join(dir, entry.name));
    }
  }
}

export async function refuseWhenFull(dir: string) {
  let used = 0;

  for (const name of await readdir(dir)) {
    used += (await sizeOf(join(dir, name))) ?? 0;
  }

  if (used > LIMIT_BYTES) {
    throw new Error(`offline files take ${used} bytes, over ${LIMIT_BYTES}`);
  }
}
