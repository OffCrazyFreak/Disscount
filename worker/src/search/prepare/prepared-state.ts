import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { replaceFile } from "../../replace-file.js";

const preparedSchema = z.object({
  /** The search rebuild and answer form the answers belong to; a newer one makes them all unused. */
  version: z.string(),
  /** How far the run got, including words still waiting for a retry. */
  ready: z.number().int().nonnegative(),
  failed: z.array(z.number().int().nonnegative()).optional(),
  preparedOn: z.string().optional(),
  /** The last Zagreb day on which the worker reached the end of the list. */
  wholeListOn: z.string().nullable(),
});

export type Prepared = z.infer<typeof preparedSchema>;

const NOTHING: Prepared = { version: "", ready: 0, wholeListOn: null };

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
