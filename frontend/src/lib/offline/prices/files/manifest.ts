import { z } from "zod";

/** The form of the files this version reads; the worker raises it when their layout changes. */
export const PRICES_FORM = 1;

// The name is a hash of the unpacked content; the size is the download's.
const fileEntrySchema = z.tuple([z.string(), z.number()]);

export type FileEntry = z.infer<typeof fileEntrySchema>;

/** worker/src/offline/manifest.ts */
export const offlineManifestSchema = z.object({
  form: z.literal(PRICES_FORM),
  // "2026-12-24|<when the archive was published>"
  version: z.string(),
  names: z.object({
    shared: fileEntrySchema,
    recent: fileEntrySchema.nullable(),
  }),
  squares: z.record(
    z.string(),
    z.object({
      prices: fileEntrySchema,
      // What turns the last day's file, named here, into this one.
      change: z.object({ from: z.string(), file: fileEntrySchema }).nullable(),
      names: fileEntrySchema.nullable(),
    }),
  ),
});

export type OfflineManifest = z.infer<typeof offlineManifestSchema>;
