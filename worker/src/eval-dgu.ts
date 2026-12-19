import { readFileSync } from "node:fs";

import { scanDguRegister } from "./stores/dgu/dgu-address-lookup.js";
import { distanceKm } from "./stores/geo-distance.js";
import { cleanUpstreamAddress } from "./stores/address-key.js";

// Graded against stores the chain's own finder or a person placed: within this the register found the same building.
const SAME_BUILDING_KM = 0.15;

interface IGoldStore {
  chain: string;
  code: string;
  address: string | null;
  city: string | null;
  lat: number;
  lon: number;
}

/**
 * Measures the DGU step on a saved register and an export of chain-pinned stores, so a matching change is judged by
 * numbers: `node dist/eval-dgu.js <register.zip> <stores.json>` (docs/MAP.md, Measuring the DGU step).
 */
async function main() {
  const [zipPath, storesPath] = process.argv.slice(2);

  if (!zipPath || !storesPath) {
    throw new Error("usage: eval-dgu <register.zip> <stores.json>");
  }

  const gold = JSON.parse(readFileSync(storesPath, "utf8")) as IGoldStore[];
  const targets = gold.map((store, index) => ({
    id: String(index),
    address: cleanUpstreamAddress(store.address) ?? "",
    city: store.city,
  }));
  const result = await scanDguRegister(
    zipPath,
    targets,
    AbortSignal.timeout(60 * 60 * 1000),
  );
  const counts = { sameBuilding: 0, elsewhere: 0, ambiguous: 0, none: 0 };

  gold.forEach((store, index) => {
    const point = result.found.get(String(index));

    if (point) {
      const near = distanceKm(point, store) <= SAME_BUILDING_KM;

      counts[near ? "sameBuilding" : "elsewhere"]++;
    } else {
      counts[result.ambiguous.has(String(index)) ? "ambiguous" : "none"]++;
    }
  });

  console.log(JSON.stringify({ stores: gold.length, ...counts }));
}

await main();
