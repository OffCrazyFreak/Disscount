import { requestPersistentStorage } from "@/lib/offline/cache/request-persistent-storage";
import {
  fetchChange,
  fetchManifest,
  fetchPriceFile,
  isStopped,
  nameOf,
  stopDownloads,
} from "@/lib/offline/prices/files/fetch-price-files";
import { applyPatch } from "@/lib/offline/prices/files/apply-patch";
import {
  type IFilePlan,
  planFiles,
} from "@/lib/offline/prices/files/plan-files";
import {
  deleteFiles,
  dropFilesExcept,
  type IHeldPrices,
  readHeld,
  readPriceFile,
  storedSizes,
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

// Null when this phone holds no older file, or no change leads from it to the file it should become.
async function updatedFile(
  from: string | undefined,
  name: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (!from) return null;

  try {
    const old = await readPriceFile(from);
    const change = old && (await fetchChange(from, name));
    if (!change) return null;

    const next = applyPatch(old, change);

    return (await nameOf(next)) === name ? next : null;
  } catch (error) {
    if (isStopped(error)) throw error;

    // The kept file or the change is damaged, and the whole file replaces both.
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

function isDue(
  held: IHeldPrices | undefined,
  wanted: string[],
  now: number,
): boolean {
  if (!held || now - held.checkedAt >= CHECK_EVERY_MS) return true;

  return wanted.some((square) => !held.wantedAt[square]);
}

// One after another, so the pages on screen keep most of the connection.
async function fetchMissing(plan: IFilePlan, isOff: () => boolean) {
  const stored = await storedFileNames();
  const before = (await readHeld())?.byContent ?? {};
  const older = new Map(
    Object.entries(plan.byContent).map(([content, name]) => [
      name,
      before[content],
    ]),
  );

  for (const name of filesOf(plan)) {
    if (isOff()) return;
    if (stored.has(name)) continue;

    const updated = await updatedFile(older.get(name), name);

    await writePriceFile(name, updated ?? (await fetchPriceFile(name)));
  }
}

function filesOf({ names, prices }: IFilePlan): string[] {
  return [...names, ...prices];
}

async function fitAreas(
  manifest: Parameters<typeof planFiles>[0],
  squares: string[],
  isOff: () => boolean,
) {
  const held = await readHeld();
  const published = held
    ? [...held.names, ...held.prices, ...Object.values(held.byContent ?? {})]
    : [];
  const sizes = new Map<string, number>();
  let plan = planFiles(manifest, squares);
  let staged = new Set<string>();

  // Keep measured sizes even for evicted files so later passes cannot repeat the same estimate.
  while (filesOf(plan).some((name) => !staged.has(name))) {
    const files = filesOf(plan);
    if (staged.size) await dropFilesExcept([...published, ...files]);
    await fetchMissing(plan, isOff);
    if (isOff()) return;
    const added = files.filter((name) => !staged.has(name));
    for (const [name, size] of await storedSizes(added)) sizes.set(name, size);
    staged = new Set(files);
    plan = planFiles(manifest, squares, sizes);
  }
  return plan;
}

async function switchTo(
  next: IHeldPrices,
  squares: string[],
  manifest: Parameters<typeof planFiles>[0],
  isOff: () => boolean,
) {
  try {
    if (isOff()) return;
    if (!squares.some((square) => manifest.squares[square])) {
      await writeHeld({ ...next, day: "", noSpace: false });
      await dropFilesExcept([]);
      return;
    }

    const kept = await fitAreas(manifest, squares, isOff);
    if (!kept || isOff()) return;
    const { leftOut } = kept;
    if (!kept.prices.length && leftOut.length) {
      await recordFullPhone(next);
      return;
    }
    await writeHeld({
      ...next,
      prices: kept.prices,
      names: kept.names,
      byContent: kept.byContent,
      leftOut,
      bytes: kept.bytes,
    });
    // Only now, so yesterday's prices stay readable until today's are complete.
    await dropFilesExcept(filesOf(kept));
    if (kept.prices.length > 0) requestPersistentStorage();
  } catch (error) {
    if (!isFull(error)) throw error;

    // Lists and cards need the room more; noted as checked, so the next opening does not download it all again.
    await recordFullPhone(next);
  }
}

async function recordFullPhone(next: IHeldPrices) {
  await deleteFiles();
  await writeHeld({
    ...next,
    prices: [],
    names: [],
    byContent: {},
    bytes: 0,
    day: "",
    noSpace: true,
  });
}

async function download({ wanted, force, isOff }: IRefresh): Promise<void> {
  const now = Date.now();
  const held = await readHeld();
  if (!force && !isDue(held, wanted, now)) return;

  // A change by hand frees the room of other places at once; no place at all can also mean a slow position or account.
  const isNewChoice = force && wanted.length > 0;
  const wantedAt = lastWanted(
    wanted,
    (!isNewChoice && held?.wantedAt) || {},
    now,
  );
  const visited = Object.keys(wantedAt).filter(
    (square) => !wanted.includes(square),
  );
  const squares = [...wanted, ...visited];
  if (squares.length === 0) return deleteFiles();

  // Nothing is chosen or allowed any more, so nothing new is downloaded and what is here goes after its two weeks.
  if (wanted.length === 0) return;

  const manifest = await fetchManifest();
  if (!manifest) return;

  const day = manifest.version.slice(0, 10);

  await switchTo(
    {
      form: manifest.form,
      day,
      prices: [],
      names: [],
      byContent: {},
      bytes: 0,
      wantedAt,
      leftOut: [],
      checkedAt: now,
      heldSince: held?.day === day ? held.heldSince : now,
    },
    squares,
    manifest,
    isOff,
  );
}

let lastTurn: Promise<void> = Promise.resolve();

// One at a time across tabs, so a change made by hand waits for a running download instead of being lost.
async function alone(run: () => Promise<void>): Promise<void> {
  if (navigator.locks) {
    await navigator.locks.request("pingai-offline-prices", run);
    return;
  }

  // Safari before 15.4 has no locks across tabs, so at least this tab waits its turn.
  const turn = lastTurn.then(run);
  lastTurn = turn.catch(() => undefined);
  await turn;
}

/** Brings the kept prices up to the day's, at most once a day unless forced or a new place came up. */
export async function refreshOfflinePrices(refresh: IRefresh): Promise<void> {
  if (refresh.wanted.length === 0 && !(await readHeld())) return;

  await alone(async () => {
    if (!refresh.isOff()) await download(refresh);
  });
}

/** Frees all their room. A download on its way is stopped first, and one in another tab stops at its next file. */
export function deleteOfflinePrices(): Promise<void> {
  stopDownloads();

  return alone(deleteFiles);
}
