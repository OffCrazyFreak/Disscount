import type pg from "pg";

import { tryPinLock } from "../../db/run-lock.js";
import { log } from "../../log.js";
import { applyCheckedPins, readCheckedStores } from "../checked-pins.js";
import { createGeoapifyBudget } from "../geocoders/geoapify-budget.js";
import { geocodeWithGeoapify } from "../geocoders/geoapify-geocoder.js";
import {
  geocodeWithNominatim,
  NOMINATIM_MIN_INTERVAL_MS,
} from "../geocoders/nominatim-geocoder.js";
import { createPinRepository, readStores } from "../pin-repository.js";
import { seedPins } from "../seed-pins.js";
import { applyPinLists } from "./apply-pin-lists.js";
import { withChainAddresses } from "./steps/address-source-step.js";
import { createDguAnchor } from "./steps/dgu-anchor.js";
import { resolveWithDgu } from "./steps/dgu-step.js";
import { resolveWithGeocoder } from "./steps/geocoder-step.js";
import { resolveWithLocators } from "./steps/locator-step.js";
import { fillPhones } from "./steps/phone-step.js";
import { findSyncTargets } from "./sync-target.js";

// Geoapify's free plan allows 3,000 requests a day at 5 a second, and pins run once a day.
const GEOAPIFY = { limit: 1_000, intervalMs: 250 };

// Public Nominatim is the last resort, so a run spends only a few minutes on it; the rest waits for the next day.
const NOMINATIM_LIMIT = 20;

// A run is mostly paced geocoder calls; anything past this is stuck.
const RUN_TIMEOUT_MS = 45 * 60 * 1000;

const RUN_EVERY_HOURS = 24;

async function isDue(pool: pg.Pool): Promise<boolean> {
  // A run that died never finished, so it does not count and the next run tries again.
  const result = await pool.query<{ due: boolean }>(
    `SELECT coalesce(max(started_at) FILTER (WHERE finished_at IS NOT NULL) < now() - make_interval(hours => $1), true) AS due
     FROM prices.store_pin_run`,
    [RUN_EVERY_HOURS],
  );

  return result.rows[0]!.due;
}

/** Lists every run, lookups once a day, both after the import; a failure is logged and never fails the import. */
interface IPinSettings {
  geoapifyApiKey: string | null;
  workDir: string;
}

export async function syncPins(
  pool: pg.Pool,
  settings: IPinSettings,
): Promise<void> {
  const lock = await tryPinLock(pool);

  if (!lock) return;

  try {
    await syncPinsLocked(pool, settings);
  } finally {
    await lock.release();
  }
}

async function syncPinsLocked(
  pool: pg.Pool,
  settings: IPinSettings,
): Promise<void> {
  try {
    const seeded = await seedPins(pool);

    if (seeded > 0) log.info("store pins seeded", { seeded });

    // After the seed, which only runs while no store has a pin.
    const checked = await applyCheckedPins(pool, await readCheckedStores());

    if (checked > 0) log.info("checked store pins applied", { checked });

    await applyPinLists(await readStores(pool), createPinRepository(pool));
  } catch (error) {
    log.warn("store pin lists failed", { error: String(error) });
    return;
  }

  if (!(await isDue(pool))) return;

  const run = await pool.query<{ id: number }>(
    "INSERT INTO prices.store_pin_run (started_at) VALUES (now()) RETURNING id",
  );
  let failure: string | null = null;

  try {
    await lookUpPins(pool, settings, AbortSignal.timeout(RUN_TIMEOUT_MS));
  } catch (error) {
    failure = String(error);
    log.warn("store pin run failed", { error: failure });
  } finally {
    await pool.query(
      "UPDATE prices.store_pin_run SET finished_at = now(), failure = $2 WHERE id = $1",
      [run.rows[0]!.id, failure],
    );
  }
}

/** Each source backs up the one before; stores all miss retry a week later, and a hand-placed pin is never overwritten. */
async function lookUpPins(
  pool: pg.Pool,
  { geoapifyApiKey, workDir }: IPinSettings,
  signal: AbortSignal,
): Promise<void> {
  const repository = createPinRepository(pool);
  const stores = await readStores(pool);
  const chainCodesOf = (chain: string) =>
    stores.filter((store) => store.chain === chain).map((store) => store.code);
  const geoapify = geoapifyApiKey
    ? createGeoapifyBudget(GEOAPIFY.limit, (address, city, abort) =>
        geocodeWithGeoapify(geoapifyApiKey, address, city, abort),
      )
    : null;

  let targets = findSyncTargets(stores);
  const located = await resolveWithLocators(
    targets,
    chainCodesOf,
    repository.save,
    signal,
  );

  const phones = await fillPhones(
    stores,
    located.records,
    repository.savePhone,
    signal,
  );

  if (phones > 0) log.info("store phones changed", { phones });

  targets = await resolveWithDgu(
    located.remaining,
    signal,
    createDguAnchor(located.records, chainCodesOf, geoapify, signal),
    repository.save,
    workDir,
    (date) => repository.saveSourceDate("dgu", date),
  );
  targets = await withChainAddresses(targets, signal);

  // Until the key is set, every target goes straight to Nominatim.
  const forGeoapify = geoapify
    ? targets.filter((target) => !target.skipGeoapify)
    : [];
  const geocoded = geoapify
    ? await resolveWithGeocoder(
        forGeoapify,
        { geocode: geoapify, ...GEOAPIFY, save: repository.save },
        signal,
      )
    : { remaining: [], failed: [] };

  for (const target of geocoded.failed) {
    await repository.recordGeoapifyMiss(target.chain, target.code);
  }

  const notForGeoapify = targets.filter(
    (target) => !forGeoapify.includes(target),
  );
  const nominatim = await resolveWithGeocoder(
    [...geocoded.remaining, ...notForGeoapify],
    {
      geocode: geocodeWithNominatim,
      limit: NOMINATIM_LIMIT,
      intervalMs: NOMINATIM_MIN_INTERVAL_MS,
      save: repository.save,
    },
    signal,
  );

  // The week-long wait starts only once the last source has missed too.
  const missed = new Set(nominatim.failed);
  const unplaced = nominatim.remaining.filter(
    (target) => !(target.lookup ?? target).address || missed.has(target),
  );

  for (const target of unplaced) {
    await repository.recordFailedAttempt(target.chain, target.code);
  }

  log.info("store pin run finished", {
    targets: findSyncTargets(stores).length,
    unplaced: unplaced.length,
  });
}
