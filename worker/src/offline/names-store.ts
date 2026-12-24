import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type pg from "pg";

import { replaceFile, saveFile } from "./file-store.js";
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

interface IWeek {
  groups: INameGroups;
  /** Kept here, since a square without prices for a day is missing from that day's list */
  files: Map<string, FileEntry | null>;
}

interface ISavedNames {
  names: IManifest["names"];
  squares: Map<string, FileEntry | null>;
}

interface ISavedWeek {
  shared: number[];
  squares: [square: string, ids: number[], file: FileEntry | null][];
}

// Null also for a damaged file, so the names are then written anew.
async function readWeek(dir: string): Promise<IWeek | null> {
  try {
    const { shared, squares } = JSON.parse(
      await readFile(join(dir, GROUPS), "utf8"),
    ) as ISavedWeek;

    return {
      groups: {
        shared,
        squares: new Map(squares.map(([square, ids]) => [square, ids])),
      },
      files: new Map(squares.map(([square, , file]) => [square, file])),
    };
  } catch {
    return null;
  }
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

  const week: ISavedWeek = {
    shared: groups.shared,
    squares: [...groups.squares].map(([square, ids]) => [
      square,
      ids,
      squares.get(square) ?? null,
    ]),
  };
  await replaceFile(join(dir, GROUPS), JSON.stringify(week));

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
  const week = last && (await readWeek(dir));

  if (
    !last ||
    !week ||
    now.getTime() - Date.parse(last.names.writtenAt) >= WEEK_MS
  ) {
    return writeWeek(pool, dir, groupNames(soldIn), now);
  }

  return {
    names: {
      ...last.names,
      recent: await saveNames(pool, dir, missingNames(soldIn, week.groups)),
    },
    squares: new Map(
      [...soldIn.keys()].map((square) => [
        square,
        week.files.get(square) ?? null,
      ]),
    ),
  };
}
