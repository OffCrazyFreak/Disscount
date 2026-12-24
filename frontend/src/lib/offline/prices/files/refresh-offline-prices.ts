import {
  fetchManifest,
  fetchPriceFile,
  nameOf,
} from "@/lib/offline/prices/files/fetch-price-files";
import { applyPatch } from "@/lib/offline/prices/files/apply-patch";
import { planFiles } from "@/lib/offline/prices/files/plan-files";
import {
  deleteOfflinePrices,
  dropFilesExcept,
  readHeld,
  readPriceFile,
  storedFileNames,
  writeHeld,
  writePriceFile,
} from "@/lib/offline/prices/files/price-files-store";

// The worker writes the files once a day.
const CHECK_EVERY_MS = 20 * 60 * 60 * 1000;

const KEPT_AFTER_VISIT_MS = 14 * 24 * 60 * 60 * 1000;

function isFull(error: unknown): boolean {
  return error instanceof DOMException && error.name === "QuotaExceededError";
}

function lastWanted(
  wanted: string[],
  before: Record<string, number>,
  now: number,
): Record<string, number> {
  const recent = Object.entries(before).filter(
    ([, at]) => now - at < KEPT_AFTER_VISIT_MS,
  );

  return {
    ...Object.fromEntries(recent),
    ...Object.fromEntries(wanted.map((square) => [square, now])),
  };
}

// Null when this phone does not hold the last day's file, or the result is not the file it should be.
async function updatedFile(
  change: { from: string; file: string } | undefined,
  name: string,
): Promise<Uint8Array | null> {
  const old = change && (await readPriceFile(change.from));
  if (!old) return null;

  const next = applyPatch(old, await fetchPriceFile(change.file));

  return (await nameOf(next)) === name ? next : null;
}

async function download(wanted: string[], force: boolean): Promise<void> {
  const now = Date.now();
  const held = await readHeld();
  const isNewPlace = wanted.some((square) => !held?.wantedAt[square]);

  if (held && !force && !isNewPlace && now - held.checkedAt < CHECK_EVERY_MS) {
    return;
  }

  const manifest = await fetchManifest();
  if (!manifest) return;

  // Asked for by hand, only the places chosen now stay, so a smaller radius frees its room at once.
  const wantedAt = lastWanted(wanted, (!force && held?.wantedAt) || {}, now);
  const visited = Object.keys(wantedAt).filter(
    (square) => !wanted.includes(square),
  );
  const plan = planFiles(manifest, [...wanted, ...visited]);
  const files = [...plan.names, ...plan.prices];
  const stored = await storedFileNames();

  // One after another, so the pages on screen keep most of the connection.
  for (const name of files) {
    if (stored.has(name)) continue;

    const updated = await updatedFile(plan.changes.get(name), name);

    await writePriceFile(name, updated ?? (await fetchPriceFile(name)));
  }

  await writeHeld({
    day: manifest.version.slice(0, 10),
    prices: plan.prices,
    names: plan.names,
    bytes: plan.bytes,
    wantedAt,
    leftOut: plan.leftOut,
    checkedAt: now,
  });
  // Only now, so yesterday's prices stay readable until today's are complete.
  await dropFilesExcept(files);
}

/** Brings the kept prices up to the day's, at most once a day unless forced or a new place came up. */
export async function refreshOfflinePrices(
  wanted: string[],
  { force = false } = {},
): Promise<void> {
  if (wanted.length === 0) return;

  async function run() {
    try {
      await download(wanted, force);
    } catch (error) {
      // Lists and cards need the room more, and these can be downloaded again.
      if (isFull(error)) await deleteOfflinePrices();
      throw error;
    }
  }

  if (!navigator.locks) return run();

  // One tab at a time; the others find the files done.
  await navigator.locks.request(
    "pingai-offline-prices",
    { ifAvailable: true },
    (lock) => (lock ? run() : undefined),
  );
}
