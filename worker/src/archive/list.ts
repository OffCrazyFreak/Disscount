import { z } from "zod";

import { log } from "../log.js";

const ARCHIVE_BASE_URL = "https://api.cijene.dev/v0";

const archiveSchema = z.object({
  date: z.iso.date(),
  url: z.url(),
  size: z.number().int().positive(),
  // Upstream republishes the day's archive after every crawl that finds new data (senko/cijene-api#126).
  updated: z.iso.datetime({ offset: true }),
});

const listSchema = z.object({ archives: z.array(z.unknown()) });

export type ArchiveVersion = z.infer<typeof archiveSchema>;

export async function fetchArchiveList(
  baseUrl = ARCHIVE_BASE_URL,
): Promise<ArchiveVersion[]> {
  const response = await fetch(`${baseUrl}/list`, {
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    throw new Error(`archive list answered ${response.status}`);
  }

  const entries = listSchema.parse(await response.json()).archives;

  // One malformed entry, usually an old day, must not stop the import of every other day.
  return entries.flatMap((entry) => {
    const parsed = archiveSchema.safeParse(entry);

    if (!parsed.success) {
      log.warn("skipping a malformed archive list entry", { entry });
    }

    return parsed.success ? [parsed.data] : [];
  });
}
