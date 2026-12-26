import { copyFile } from "node:fs/promises";

import type pg from "pg";

import type { ArchiveVersion } from "../src/archive/list.js";
import type { IRunDependencies } from "../src/run.js";

import { createMemoryStore } from "./memory-store.js";

export function archiveVersion(date: string, hour = "11:07"): ArchiveVersion {
  return {
    date,
    url: `https://example.test/${date}.zip`,
    size: 1,
    updated: `${date}T${hour}:00+01:00`,
  };
}

// A run on the given Zagreb day over the given archive list, whose every download is the given ZIP.
export function runDeps(input: {
  pool: pg.Pool;
  workDir: string;
  today: string;
  archives: ArchiveVersion[];
  zip: string;
  store?: IRunDependencies["store"];
}): IRunDependencies {
  return {
    store: input.store ?? createMemoryStore(),
    pool: input.pool,
    workDir: input.workDir,
    now: () => new Date(`${input.today}T10:30:00Z`),
    fetchArchiveList: async () => input.archives,
    downloadArchive: async (_: ArchiveVersion, path: string) => {
      await copyFile(input.zip, path);
      return { path, etag: '"fixture"' };
    },
  };
}
