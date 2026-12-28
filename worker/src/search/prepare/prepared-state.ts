import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { replaceFile } from "../../replace-file.js";

const preparedSchema = z.object({
  /** The search rebuild the answers belong to; a newer one makes them all unused. */
  rebuiltAt: z.string(),
  /** How many of the likely searches are ready, from the first on. */
  ready: z.number(),
  /** The last Zagreb day on which the whole list was started. */
  wholeListOn: z.string().nullable(),
});

export type Prepared = z.infer<typeof preparedSchema>;

const NOTHING: Prepared = { rebuiltAt: "", ready: 0, wholeListOn: null };

function statePath(workDir: string) {
  return join(workDir, "state", "prepared-searches.json");
}

/** A lost or broken file only means that some searches are prepared twice. */
export async function readPrepared(workDir: string): Promise<Prepared> {
  try {
    return preparedSchema.parse(
      JSON.parse(await readFile(statePath(workDir), "utf8")),
    );
  } catch {
    return NOTHING;
  }
}

export async function savePrepared(workDir: string, prepared: Prepared) {
  await mkdir(join(workDir, "state"), { recursive: true });
  await replaceFile(statePath(workDir), JSON.stringify(prepared));
}
