import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

/** What a source holds: per chain (or for the API) the names of its parts. */
export type Inventory = Record<string, string[]>;

const inventorySchema = z.record(z.string(), z.array(z.string()));

function inventoryPath(workDir: string) {
  return join(workDir, "state", "upstream-seen.json");
}

/** Empty before the first run and after a lost volume, which then learns what is there without reporting it. */
export async function readSeen(workDir: string): Promise<Inventory> {
  try {
    const text = await readFile(inventoryPath(workDir), "utf8");

    return inventorySchema.parse(JSON.parse(text));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};

    throw error;
  }
}

export async function writeSeen(workDir: string, seen: Inventory) {
  const path = inventoryPath(workDir);

  await mkdir(join(workDir, "state"), { recursive: true });
  await writeFile(`${path}.tmp`, JSON.stringify(seen));
  // Replaced in one step, so a run stopped halfway never leaves half a file.
  await rename(`${path}.tmp`, path);
}
