import { normalizeCity } from "../address-key.js";
import { townsAgree } from "../sync/matching/address-place.js";
import { sanitizeCoordinates } from "../croatia-bounds.js";
import { etrs89LaeaToWgs84 } from "./laea.js";
import type { IDguCandidate, IDguTarget } from "./dgu-types.js";

// The same street and number can exist in several villages, so farther apart than this, picking one would be a guess.
const MAX_SPREAD_M = 300;

type Point = { lat: number; lon: number };

export interface IDguResult {
  found: Map<string, Point>;
  /** Targets whose town has the address in far-apart places, with each place. */
  ambiguous: Map<string, Point[]>;
}

export function resolveCandidates(
  targets: IDguTarget[],
  candidates: IDguCandidate[],
  names: Map<number, string>,
  // Villages the target's address names after the street, which count as its town too.
  places: string[][] = [],
): IDguResult {
  const byTarget = new Map<number, IDguCandidate[]>();

  for (const candidate of candidates) {
    const list = byTarget.get(candidate.target);

    if (list) list.push(candidate);
    else byTarget.set(candidate.target, [candidate]);
  }

  const found = new Map<string, Point>();
  const ambiguous = new Map<string, Point[]>();

  for (const [index, list] of byTarget) {
    const id = targets[index]!.id;
    const pool = candidatePool(
      list,
      normalizeCity(targets[index]!.city),
      places[index] ?? [],
      names,
    ).flatMap((candidate) => {
      const point = toPoint(candidate);

      return point ? [{ candidate, point }] : [];
    });

    if (pool.length === 0) continue;

    if (spreadMetres(pool.map(({ candidate }) => candidate)) <= MAX_SPREAD_M) {
      found.set(id, pool[0]!.point);
    } else {
      ambiguous.set(
        id,
        pool.map(({ point }) => point),
      );
    }
  }

  return { found, ambiguous };
}

function toPoint(candidate: IDguCandidate): Point | null {
  const { lat, lon } = etrs89LaeaToWgs84(candidate.northing, candidate.easting);

  return sanitizeCoordinates(lat, lon);
}

// Town words, not exact names, as the locator matching compares them: "Umag" is in "Umag - Umago".
function candidatePool(
  list: IDguCandidate[],
  city: string,
  places: string[],
  names: Map<number, string>,
): IDguCandidate[] {
  const towns = [city, ...places].filter(Boolean);

  // Without a town, a single hit is the only one safe enough to trust.
  if (towns.length === 0) return list.length === 1 ? list : [];

  const inTown = list.filter((candidate) =>
    candidate.refs.some((ref) => townsAgree([names.get(ref) ?? ""], towns)),
  );
  const exact = inTown.filter((candidate) => candidate.exact);

  return exact.length > 0 ? exact : inTown;
}

// The register's coordinates are metres (EPSG:3035), so plain distances work.
function spreadMetres(list: IDguCandidate[]): number {
  let spread = 0;

  for (const a of list) {
    for (const b of list) {
      spread = Math.max(
        spread,
        Math.hypot(a.northing - b.northing, a.easting - b.easting),
      );
    }
  }

  return spread;
}
