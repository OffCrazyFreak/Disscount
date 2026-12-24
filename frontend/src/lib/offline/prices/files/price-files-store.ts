import { clear, createStore, delMany, get, keys, set } from "idb-keyval";

/** What the phone holds and reads from; it moves on in one write, once every new file is in. */
export interface IHeldPrices {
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

export function readHeld(): Promise<IHeldPrices | undefined> {
  return get<IHeldPrices>(HELD, filesStore());
}

export function writeHeld(held: IHeldPrices): Promise<void> {
  return set(HELD, held, filesStore());
}

export function readPriceFile(name: string): Promise<Uint8Array | undefined> {
  return get<Uint8Array>(name, filesStore());
}

export function writePriceFile(name: string, content: Uint8Array) {
  return set(name, content, filesStore());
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

export function deleteOfflinePrices(): Promise<void> {
  return clear(filesStore());
}
