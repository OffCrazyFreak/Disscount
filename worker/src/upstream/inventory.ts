import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { log } from "../log.js";

/** What a source holds: per chain (or for the API) the names of its parts. */
export type Inventory = Record<string, string[]>;

const inventorySchema = z.record(z.string(), z.array(z.string()));

function inventoryPath(workDir: string) {
  return join(workDir, "state", "upstream-seen.json");
}

/** Empty before the first run, or when the file is lost or damaged: the run then learns what is there without a report. */
export async function readSeen(workDir: string): Promise<Inventory> {
  try {
    const text = await readFile(inventoryPath(workDir), "utf8");

    return inventorySchema.parse(JSON.parse(text));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      log.warn("the list of what upstream had is unreadable", {
        error: String(error),
      });
    }

    return {};
  }
}

export async function writeSeen(workDir: string, seen: Inventory) {
  const path = inventoryPath(workDir);

  await mkdir(join(workDir, "state"), { recursive: true });
  await writeFile(`${path}.tmp`, JSON.stringify(seen));
  // Replaced in one step, so a run stopped halfway never leaves half a file.
  await rename(`${path}.tmp`, path);
}
