import {
  clear,
  createStore,
  delMany,
  get,
  getMany,
  keys,
  set,
  type UseStore,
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
  /** The same files by what they hold */
  byContent: Record<string, string>;
  bytes: number;
  noSpace?: boolean;
  /** When each square was last near a chosen place, so a visited town goes two weeks later */
  wantedAt: Record<string, number>;
  leftOut: string[];
  checkedAt: number;
  /** When this phone first held this day's prices */
  heldSince: number;
}

const HELD = "held";
let fullPhone: IHeldPrices | undefined;

let store: UseStore | undefined;

// iPhones drop the connection while the app is in the background, and WebKit's advice is to open it again.
function isConnectionLost(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "InvalidStateError" || error.name === "UnknownError")
  );
}

// A database of its own, so a mistake here never touches lists or cards. Made late, as the server has no indexedDB.
async function inStore<T>(run: (files: UseStore) => Promise<T>): Promise<T> {
  store ??= createStore("pingai-offline-prices", "files");

  try {
    return await run(store);
  } catch (error) {
    if (!isConnectionLost(error)) throw error;

    store = createStore("pingai-offline-prices", "files");

    return run(store);
  }
}

/** Files of another form, kept by an older version of the app, count as none. */
export async function readHeld(): Promise<IHeldPrices | undefined> {
  const held = await inStore((files) => get<IHeldPrices>(HELD, files));

  // Another tab can save a working copy after this tab ran out of space.
  if (!held) return fullPhone;
  fullPhone = undefined;
  return held.form === PRICES_FORM ? held : undefined;
}

export async function writeHeld(held: IHeldPrices): Promise<void> {
  try {
    await inStore((files) => set(HELD, held, files));
    fullPhone = undefined;
  } catch (error) {
    if (
      !held.noSpace ||
      !(error instanceof DOMException) ||
      error.name !== "QuotaExceededError"
    )
      throw error;
    fullPhone = held;
  }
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
  const file = await inStore((files) => get<IStoredFile>(name, files));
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

  await inStore((files) => set(name, file, files));
}

/** The room the files take on this phone. */
export async function storedSizes(names: string[]) {
  const files = await inStore((store) =>
    getMany<IStoredFile | undefined>(names, store),
  );

  return new Map(
    names.map((name, index) => {
      const file = files[index];
      if (!file) throw new Error("Missing offline price file");
      return [name, file.content.byteLength] as const;
    }),
  );
}

export async function storedFileNames(): Promise<Set<string>> {
  const names = (await inStore((files) => keys(files))).map(String);

  return new Set(names.filter((name) => name !== HELD));
}

export async function dropFilesExcept(kept: string[]): Promise<void> {
  const keep = new Set(kept);
  const stored = await storedFileNames();

  await inStore((files) =>
    delMany(
      [...stored].filter((name) => !keep.has(name)),
      files,
    ),
  );
}

export function deleteFiles(): Promise<void> {
  fullPhone = undefined;
  return inStore((files) => clear(files));
}
