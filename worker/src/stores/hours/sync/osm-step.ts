import type { IStoreRow } from "../../pin-repository.js";
import { fetchOsmShops, type IOsmShop } from "../fetchers/osm-hours-source.js";
import { isHoursSourceEnabled } from "../hours-chains.js";
import type { HoursRepository } from "./hours-repository.js";
import { gateRun } from "./run-gate.js";
import { storeKey } from "../../store-key.js";
import { distanceKm } from "../../geo-distance.js";
import { log } from "../../../log.js";

// The card's measurement: matched OSM shops sit a median 33 m from our pin.
const MAX_DISTANCE_KM = 0.15;

function nearestShop(store: IStoreRow, shops: IOsmShop[]): IOsmShop | null {
  const pin = { lat: store.lat!, lon: store.lon! };
  const near = shops
    .filter((shop) => shop.chain === store.chain)
    .map((shop) => ({ shop, km: distanceKm(pin, shop) }))
    .filter(({ km }) => km <= MAX_DISTANCE_KM)
    .sort((a, b) => a.km - b.km);

  // Two shops of the same chain this close cannot be told apart.
  if (near.length > 1 && near[1]!.km - near[0]!.km < 0.03) return null;

  return near[0]?.shop ?? null;
}

/** A chain's own row is never replaced, because `saveStoreHours` guards it. */
export async function runOsmStep(
  repository: HoursRepository,
  directory: IStoreRow[],
  covered: ReadonlySet<string>,
  signal: AbortSignal,
): Promise<void> {
  if (!isHoursSourceEnabled("", "osm")) return;

  try {
    const shops = await fetchOsmShops(signal);
    const matches = directory.flatMap((store) => {
      if (store.lat == null || store.lon == null) return [];
      if (covered.has(storeKey(store.chain, store.code))) return [];

      const shop = nearestShop(store, shops);

      return shop ? [{ store, shop }] : [];
    });
    const status = gateRun(
      matches.length,
      await repository.readAcceptedCount("template", "osm"),
    );

    if (status === "accepted") {
      const now = new Date();

      for (const { store, shop } of matches) {
        await repository.saveStoreHours(
          { chain: store.chain, code: store.code },
          shop.hours,
          "osm",
          null,
          now,
        );
      }
    }

    await repository.recordRun("template", "osm", status, matches.length);
  } catch (error) {
    log.warn("OpenStreetMap hours failed", { error: String(error) });
    await repository.recordRun(
      "template",
      "osm",
      "failed",
      null,
      String(error),
    );
  }
}
