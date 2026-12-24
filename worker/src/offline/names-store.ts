import type pg from "pg";

import type { FileEntry, IManifest } from "./manifest.js";
import { groupNames, namesFile } from "./names.js";
import { saveWithChanges } from "./save-with-changes.js";

interface ISavedNames {
  shared: FileEntry;
  squares: Map<string, FileEntry | null>;
}

/** Saves the day's names, of which phones that hold older ones download only what changed. */
export async function saveNames(
  pool: pg.Pool,
  dir: string,
  soldIn: Map<string, Int32Array>,
  older: IManifest[],
): Promise<ISavedNames> {
  const groups = groupNames(soldIn);
  const squares = new Map<string, FileEntry | null>();

  for (const [square, ids] of groups.squares) {
    squares.set(
      square,
      ids.length === 0
        ? null
        : await saveWithChanges(
            dir,
            await namesFile(pool, ids),
            older.map((manifest) => manifest.squares[square]?.names?.[0]),
          ),
    );
  }

  const shared = await saveWithChanges(
    dir,
    await namesFile(pool, groups.shared),
    older.map(({ names }) => names[0]),
  );

  return { shared, squares };
}
