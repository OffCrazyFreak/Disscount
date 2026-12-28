// Upstream data has stores with latitude and longitude swapped, which this generous box catches.
export const BOUNDS = {
  minLat: 42.3,
  maxLat: 46.6,
  minLon: 13.4,
  maxLon: 19.5,
};

export function isInCroatia(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= BOUNDS.minLat &&
    lat <= BOUNDS.maxLat &&
    lon >= BOUNDS.minLon &&
    lon <= BOUNDS.maxLon
  );
}
