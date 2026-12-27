import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

import { log } from "../log.js";
import { replaceFile } from "../replace-file.js";

/** What a source holds: per chain (or for the API) the names of its parts. */
export type Inventory = Record<string, string[]>;

const seenSchema = z.object({
  parts: z.record(z.string(), z.array(z.string())),
  /** When a file of one chain, as "konzum/stores.csv", was first not there. */
  missingSince: z.record(z.string(), z.string()).default({}),
  checkedAt: z.string(),
});

export type Seen = z.infer<typeof seenSchema>;

/** The price files and the API are checked by different steps, so each has its own file. */
export type SeenTopic = "files" | "api";

function seenPath(workDir: string, topic: SeenTopic) {
  return join(workDir, "state", `upstream-${topic}.json`);
}

/** Null before the first run, or when the file is lost or damaged: the run then learns what is there without a report. */
export async function readSeen(
  workDir: string,
  topic: SeenTopic,
): Promise<Seen | null> {
  try {
    const text = await readFile(seenPath(workDir, topic), "utf8");

    return seenSchema.parse(JSON.parse(text));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      log.warn("the list of what upstream had is unreadable", {
        topic,
        error: String(error),
      });
    }

    return null;
  }
}

export async function writeSeen(workDir: string, topic: SeenTopic, seen: Seen) {
  await mkdir(join(workDir, "state"), { recursive: true });
  await replaceFile(seenPath(workDir, topic), JSON.stringify(seen));
}
