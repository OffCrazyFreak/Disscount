import {
  clear,
  createStore,
  delMany,
  get,
  getMany,
  keys,
  set,
} from "idb-keyval";

import { PRICES_FORM } from "@/lib/offline/prices/files/manifest";

/** What the phone holds and reads from; it moves on in one write, once every new file is in. */
export interface IHeldPrices {
  form: number;
  /** The day of the prices */
  day: string;
  /** File names */
  prices: string[];
  names: string[];
  bytes: number;
  /** When each square was last near a chosen place, so a visited town goes two weeks later */
  wantedAt: Record<string, number>;
  leftOut: string[];
  checkedAt: number;
}

const HELD = "held";

let store: ReturnType<typeof createStore> | undefined;

// A database of its own, so a problem here never touches lists or cards. Made late, as the server has no indexedDB.
function filesStore() {
  store ??= createStore("pingai-offline-prices", "files");
  return store;
}

/** Files of another form, kept by an older version of the app, count as none. */
export async function readHeld(): Promise<IHeldPrices | undefined> {
  const held = await get<IHeldPrices>(HELD, filesStore());

  return held?.form === PRICES_FORM ? held : undefined;
}

export function writeHeld(held: IHeldPrices): Promise<void> {
  return set(HELD, held, filesStore());
}

interface IStoredFile {
  content: ArrayBuffer;
  isPacked: boolean;
}

function through(
  content: Uint8Array<ArrayBuffer> | ArrayBuffer,
  change: ReadableWritablePair<Uint8Array, BufferSource>,
): Promise<ArrayBuffer> {
  return new Response(
    new Response(content).body!.pipeThrough(change),
  ).arrayBuffer();
}

export async function readPriceFile(
  name: string,
): Promise<Uint8Array<ArrayBuffer> | undefined> {
  const file = await get<IStoredFile>(name, filesStore());
  if (!file) return undefined;

  return new Uint8Array(
    file.isPacked
      ? await through(file.content, new DecompressionStream("gzip"))
      : file.content,
  );
}

/** Packed, as the content is about four times larger than its download. */
export async function writePriceFile(
  name: string,
  content: Uint8Array<ArrayBuffer>,
): Promise<void> {
  // Safari before 16.4 cannot pack.
  const isPacked = typeof CompressionStream !== "undefined";
  const file: IStoredFile = {
    isPacked,
    content: isPacked
      ? await through(content, new CompressionStream("gzip"))
      : content.slice().buffer,
  };

  await set(name, file, filesStore());
}

/** The room the files take on this phone. */
export async function storedBytes(names: string[]): Promise<number> {
  const files = await getMany<IStoredFile | undefined>(names, filesStore());

  return files.reduce((sum, file) => sum + (file?.content.byteLength ?? 0), 0);
}

export async function storedFileNames(): Promise<Set<string>> {
  const names = (await keys(filesStore())).map(String);

  return new Set(names.filter((name) => name !== HELD));
}

export async function dropFilesExcept(kept: string[]): Promise<void> {
  const keep = new Set(kept);
  const stored = await storedFileNames();

  await delMany(
    [...stored].filter((name) => !keep.has(name)),
    filesStore(),
  );
}

export function deleteFiles(): Promise<void> {
  return clear(filesStore());
}
