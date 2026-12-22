import { placesAgree, readPlacedAddress } from "./address-place.js";
import { streetsMatch } from "../../address-key.js";

interface IPointRecord {
  address: string;
  city?: string;
  lat: number;
  lon: number;
}

/** Records sharing a point at different addresses drop, as the source misplaced at least one, unknown which. */
export function withoutSharedPoints<T extends IPointRecord>(records: T[]): T[] {
  const groups = new Map<string, T[]>();

  for (const record of records) {
    const point = `${record.lat},${record.lon}`;

    groups.set(point, [...(groups.get(point) ?? []), record]);
  }

  const kept = new Map(
    [...groups].map(([point, group]) => [point, sameAddress(group)]),
  );

  return records.filter((record) => kept.get(`${record.lat},${record.lon}`));
}

function sameAddress(group: IPointRecord[]): boolean {
  if (group.length === 1) return true;

  const [first, ...rest] = group.map((record) => ({
    city: record.city,
    address: readPlacedAddress(record.address),
  }));

  if (!first) return true;

  return rest.every(
    ({ city, address }) =>
      address.number === first.address.number &&
      streetsMatch(address.tokens, first.address.tokens, true) &&
      ((placeless(city, address) && placeless(first.city, first.address)) ||
        placesAgree(city, address, first.city, first.address)),
  );
}

function placeless(city: string | undefined, address: { places: string[] }) {
  return !city && address.places.length === 0;
}
