import { lookupDguAddresses } from "../../dgu/dgu-address-lookup.js";
import { pickNearAnchor } from "../../dgu/near-anchor.js";
import type { SaveLocation } from "../../pin-repository.js";
import { storeKey } from "../../store-key.js";
import type { ISyncTarget } from "../sync-target.js";
import { log } from "../../../log.js";

/** Skipped with nothing to place, as it is an 84 MB download; a failed download defers targets to the geocoders. */
export async function resolveWithDgu(
  targets: ISyncTarget[],
  signal: AbortSignal,
  anchorFor: (
    target: ISyncTarget,
  ) => Promise<{ lat: number; lon: number } | null>,
  save: SaveLocation,
  downloadDir: string,
  saveRegisterDate: (date: string) => Promise<void>,
): Promise<ISyncTarget[]> {
  const withAddress = targets.filter((target) => target.address);
  if (withAddress.length === 0) return targets;

  let result: Awaited<ReturnType<typeof lookupDguAddresses>>;

  try {
    result = await lookupDguAddresses(
      withAddress.map((target) => ({
        id: storeKey(target.chain, target.code),
        address: target.address ?? "",
        city: target.city,
      })),
      signal,
      downloadDir,
    );
  } catch (error) {
    log.warn("DGU lookup failed", { error: String(error) });
    return targets;
  }

  const remaining: ISyncTarget[] = [];

  for (const target of targets) {
    const key = storeKey(target.chain, target.code);
    const places = result.ambiguous.get(key);
    const anchor = places ? await anchorFor(target) : null;
    const point =
      result.found.get(key) ??
      (places && anchor ? pickNearAnchor(places, anchor) : null);

    if (point) {
      await save(target, {
        ...point,
        source: "dgu",
        precision: "building",
      });
    } else {
      remaining.push(target);
    }
  }

  if (result.registerDate) {
    // Only the map credit uses it, so a failed write never fails the pins saved above.
    await saveRegisterDate(result.registerDate).catch((error: unknown) =>
      log.warn("DGU register date not saved", { error: String(error) }),
    );
  }

  return remaining;
}
