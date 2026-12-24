import { openFile, saveFile } from "./file-store.js";
import { makePatch } from "./format/make-patch.js";
import type { IManifest, ISquareFiles } from "./manifest.js";

// A change nearly as large as the file is not worth a second way to get it.
const WORTH_BELOW = 0.7;

/** Saves a square's prices and, for phones that hold the last day's, only what changed since. */
export async function saveSquarePrices(
  dir: string,
  square: string,
  content: Uint8Array,
  last: IManifest | null,
): Promise<Omit<ISquareFiles, "names">> {
  const prices = await saveFile(dir, content);
  const from = last?.squares[square]?.prices[0];
  const old = from && from !== prices[0] ? await openFile(dir, from) : null;
  if (!from || !old) return { prices, change: null };

  const file = await saveFile(dir, makePatch(old, content));

  return {
    prices,
    change: file[1] < prices[1] * WORTH_BELOW ? { from, file } : null,
  };
}
