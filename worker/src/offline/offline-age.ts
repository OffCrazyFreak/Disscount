import { readManifest } from "./file-store.js";

// Files are written daily, so two days mean a day failed for good.
const OLD_AFTER_MS = 2 * 24 * 60 * 60 * 1000;

/** Whether phones have been kept on old prices; never written counts too, since they then get none. */
export async function offlineIsOld(dir: string, now: Date): Promise<boolean> {
  const manifest = await readManifest(dir);

  return (
    !manifest || now.getTime() - Date.parse(manifest.writtenAt) > OLD_AFTER_MS
  );
}
