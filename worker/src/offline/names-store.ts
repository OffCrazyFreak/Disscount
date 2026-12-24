import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { saveFile } from "./file-store.js";
import type { FileEntry, IManifest } from "./manifest.js";
import {
  groupNames,
  missingNames,
  namesFile,
  type INameGroups,
} from "./names.js";

// Which names the week's files hold; the gateway serves only the manifest and files named by a hash.
const GROUPS = "names-groups.json";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface ISavedNames {
  names: IManifest["names"];
  squares: Map<string, FileEntry | null>;
}

async function readGroups(dir: string): Promise<INameGroups | null> {
  const text = await readFile(join(dir, GROUPS), "utf8").catch(() => null);
  if (text === null) return null;

  const saved = JSON.parse(text) as {
    shared: number[];
    squares: [string, number[]][];
  };

  return { shared: saved.shared, squares: new Map(saved.squares) };
}

async function saveNames(pool: pg.Pool, dir: string, ids: number[]) {
  return ids.length === 0 ? null : saveFile(dir, await namesFile(pool, ids));
}

async function writeWeek(
  pool: pg.Pool,
  dir: string,
  groups: INameGroups,
  now: Date,
): Promise<ISavedNames> {
  const squares = new Map<string, FileEntry | null>();

  for (const [square, ids] of groups.squares) {
    squares.set(square, await saveNames(pool, dir, ids));
  }

  const shared = await saveFile(dir, await namesFile(pool, groups.shared));

  await writeFile(
    join(dir, GROUPS),
    JSON.stringify({ shared: groups.shared, squares: [...groups.squares] }),
  );

  return {
    names: { writtenAt: now.toISOString(), shared, recent: null },
    squares,
  };
}

/** A new set of names once a week, and in between one small file with the products that came since. */
export async function saveAllNames(
  pool: pg.Pool,
  dir: string,
  soldIn: Map<string, Int32Array>,
  last: IManifest | null,
  now: Date,
): Promise<ISavedNames> {
  const groups = last && (await readGroups(dir));

  if (
    !last ||
    !groups ||
    now.getTime() - Date.parse(last.names.writtenAt) >= WEEK_MS
  ) {
    return writeWeek(pool, dir, groupNames(soldIn), now);
  }

  return {
    names: {
      ...last.names,
      recent: await saveNames(pool, dir, missingNames(soldIn, groups)),
    },
    squares: new Map(
      [...soldIn.keys()].map((square) => [
        square,
        last.squares[square]?.names ?? null,
      ]),
    ),
  };
}
