import { openFile, saveChange, saveFile } from "./file-store.js";
import { makePatch } from "./format/make-patch.js";
import type { FileEntry } from "./manifest.js";

/** Saves a file and what changed since each older one a phone may still hold. */
export async function saveWithChanges(
  dir: string,
  content: Uint8Array,
  older: (string | undefined)[],
): Promise<FileEntry> {
  const saved = await saveFile(dir, content);

  for (const from of new Set(older)) {
    if (!from || from === saved[0]) continue;

    const old = await openFile(dir, from);
    if (old) await saveChange(dir, from, saved, makePatch(old, content));
  }

  return saved;
}
