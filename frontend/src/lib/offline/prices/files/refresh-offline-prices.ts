import {
  fetchManifest,
  fetchPriceFile,
  nameOf,
} from "@/lib/offline/prices/files/fetch-price-files";
import { applyPatch } from "@/lib/offline/prices/files/apply-patch";
import { planFiles } from "@/lib/offline/prices/files/plan-files";
import {
  deleteFiles,
  dropFilesExcept,
  type IHeldPrices,
  readHeld,
  readPriceFile,
  storedBytes,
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

// Null when this phone does not hold the last day's file, or the change does not lead to the file it should.
async function updatedFile(
  change: { from: string; file: string } | undefined,
  name: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const old = change && (await readPriceFile(change.from));
  if (!old) return null;

  try {
    const next = applyPatch(old, await fetchPriceFile(change.file));

    return (await nameOf(next)) === name ? next : null;
  } catch {
    return null;
  }
}

interface IRefresh {
  wanted: string[];
  /** Asked for by hand: at once, and only for the places chosen now */
  force: boolean;
  /** Asked before each file, so switching off also stops a download on its way */
  isOff: () => boolean;
}

async function download({ wanted, force, isOff }: IRefresh): Promise<void> {
  const now = Date.now();
  const held = await readHeld();
  const isNewPlace = wanted.some((square) => !held?.wantedAt[square]);

  if (held && !force && !isNewPlace && now - held.checkedAt < CHECK_EVERY_MS) {
    return;
  }

  // Only the places chosen now stay after a change by hand, so a smaller radius frees its room at once.
  const wantedAt = lastWanted(wanted, (!force && held?.wantedAt) || {}, now);

  if (Object.keys(wantedAt).length === 0) return deleteFiles();

  const manifest = await fetchManifest();
  if (!manifest) return;

  const visited = Object.keys(wantedAt).filter(
    (square) => !wanted.includes(square),
  );
  const plan = planFiles(manifest, [...wanted, ...visited]);
  const files = [...plan.names, ...plan.prices];
  const next: IHeldPrices = {
    form: manifest.form,
    day: manifest.version.slice(0, 10),
    prices: plan.prices,
    names: plan.names,
    bytes: 0,
    wantedAt,
    leftOut: plan.leftOut,
    checkedAt: now,
  };

  try {
    const stored = await storedFileNames();

    // One after another, so the pages on screen keep most of the connection.
    for (const name of files) {
      if (isOff()) return;
      if (stored.has(name)) continue;

      const updated = await updatedFile(plan.changes.get(name), name);

      await writePriceFile(name, updated ?? (await fetchPriceFile(name)));
    }

    if (isOff()) return;

    await writeHeld({ ...next, bytes: await storedBytes(files) });
    // Only now, so yesterday's prices stay readable until today's are complete.
    await dropFilesExcept(files);
  } catch (error) {
    if (!isFull(error)) throw error;

    // Lists and cards need the room more; noted as checked, so the next opening does not download it all again.
    await deleteFiles();
    await writeHeld({ ...next, prices: [], names: [] });
  }
}

// One at a time across tabs, so a change made by hand waits for a running download instead of being lost.
async function alone(run: () => Promise<void>): Promise<void> {
  if (!navigator.locks) return run();

  await navigator.locks.request("pingai-offline-prices", run);
}

/** Brings the kept prices up to the day's, at most once a day unless forced or a new place came up. */
export async function refreshOfflinePrices(refresh: IRefresh): Promise<void> {
  if (refresh.wanted.length === 0 && !(await readHeld())) return;

  await alone(async () => {
    if (!refresh.isOff()) await download(refresh);
  });
}

/** Frees all their room, once a download on its way has stopped. */
export function deleteOfflinePrices(): Promise<void> {
  return alone(deleteFiles);
}
