import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";

import { fetchStream } from "../http.js";
import {
  matchedOnlyByStem,
  normalizeCity,
  parseAddress,
  streetsMatch,
} from "../address-key.js";
import {
  componentRefs,
  featureId,
  houseNumber,
  kindOf,
  STREET_KIND,
  pointNorthingEasting,
  spellingText,
} from "./gml-fields.js";
import { readPlacedAddress } from "../sync/matching/address-place.js";
import { resolveCandidates, type IDguResult } from "./dgu-resolve.js";
import { createStreetIndex } from "./dgu-street-index.js";
import {
  saveDownload,
  scanZipMembers,
  zipMemberDate,
} from "./dgu-zip-stream.js";
import type { IDguCandidate, IDguTarget } from "./dgu-types.js";

export { DGU_ATTRIBUTION } from "./dgu-attribution.js";

const DGU_ZIP_URL =
  "https://geoportal.dgu.hr/services/atom/INSPIRE_Addresses_(AD).zip";

/** Downloads the register, then reads it once; about 84 MB zipped. */
export async function lookupDguAddresses(
  targets: IDguTarget[],
  signal: AbortSignal,
  // On the work volume: the container's /tmp is a 16 MB tmpfs.
  downloadDir: string,
): Promise<IDguResult & { registerDate: string | null }> {
  const dir = await mkdtemp(join(downloadDir, "dgu-"));

  try {
    const zipPath = join(dir, "addresses.zip");

    await saveDownload(await fetchStream(DGU_ZIP_URL, signal), zipPath, signal);

    const result = await scanDguRegister(zipPath, targets, signal);
    // Only the map credit needs the date, so a failed read never costs the scan.
    const registerDate = await zipMemberDate(zipPath, signal).catch(() => null);

    return { ...result, registerDate };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** One streaming pass over a saved register, because its GML is 2.6 GB; `eval-dgu.ts` runs it on a local copy. */
export async function scanDguRegister(
  zipPath: string,
  targets: IDguTarget[],
  signal: AbortSignal,
): Promise<IDguResult> {
  const parsed = targets.map((target) => readPlacedAddress(target.address));
  const streetIndex = createStreetIndex(parsed);

  // Only streets some target could be on are kept, so memory stays small.
  const streets = new Map<number, { tokens: string[]; targets: number[] }>();
  const names = new Map<number, string>();
  const candidates: IDguCandidate[] = [];
  let streetsSeen = false;

  function onStreet(member: string) {
    streetsSeen = true;

    const id = featureId(member);
    const name = spellingText(member);
    const match = id !== null && name ? streetIndex.match(name) : null;

    if (id !== null && match) streets.set(id, match);
  }

  function onName(member: string) {
    const id = featureId(member);
    const name = spellingText(member);

    if (id !== null && name) names.set(id, flat(normalizeCity(name)));
  }

  function onAddress(member: string) {
    // Thoroughfares are read before addresses; the filter relies on it.
    if (!streetsSeen) throw new Error("DGU addresses read before streets");

    const refs = componentRefs(member);
    const street = refs
      .filter((ref) => kindOf(ref) === STREET_KIND)
      .map((ref) => streets.get(ref))
      .find(Boolean);

    if (!street) return;

    const number = parseAddress(`ulica ${houseNumber(member) ?? ""}`).number;
    const point = pointNorthingEasting(member);

    if (!number || !point) return;

    for (const target of street.targets) {
      const own = parsed[target]!;

      // Either end of a range like "75-77" may be the one the register lists.
      const ends = [own.number, own.rangeEnd];

      if (
        !ends.includes(number) ||
        !streetsMatch(own.tokens, street.tokens, true)
      )
        continue;

      candidates.push({
        target,
        northing: point[0],
        easting: point[1],
        refs: refs.filter((ref) => kindOf(ref) !== STREET_KIND),
        exact: !matchedOnlyByStem(parsed[target]!.tokens, street.tokens),
      });
    }
  }

  await scanZipMembers(
    zipPath,
    [
      ["ThoroughfareName.gml", onStreet],
      ["PostalDescriptor.gml", onName],
      ["AdminUnitName.gml", onName],
      ["Address.gml", onAddress],
    ],
    signal,
  );

  return resolveCandidates(
    targets,
    candidates,
    names,
    parsed.map((address) => address.places),
  );
}

// Copies a string so it no longer references the text chunk it was cut from.
function flat(text: string): string {
  return Buffer.from(text).toString();
}
