import { distanceKm, type ILatLon } from "@/utils/geo/distance";

// As the worker cuts the map (worker/src/offline/square.ts); another cut needs a new form of the files.
const ROWS_PER_DEGREE = 10;
const COLUMN_DEGREES = 0.14;

const KM_PER_DEGREE = 111.195;

function clamp(value: number, low: number, high: number) {
  return Math.min(Math.max(value, low), high);
}

/** Every square a circle touches, the one that holds its centre first. */
export function squaresAround(center: ILatLon, radiusKm: number): string[] {
  const latReach = radiusKm / KM_PER_DEGREE;
  const lonReach = latReach / Math.cos((center.lat * Math.PI) / 180);
  const found: { square: string; km: number }[] = [];

  for (
    let row = Math.floor((center.lat - latReach) * ROWS_PER_DEGREE);
    row <= Math.floor((center.lat + latReach) * ROWS_PER_DEGREE);
    row++
  ) {
    for (
      let column = Math.floor((center.lon - lonReach) / COLUMN_DEGREES);
      column <= Math.floor((center.lon + lonReach) / COLUMN_DEGREES);
      column++
    ) {
      const nearest = {
        lat: clamp(
          center.lat,
          row / ROWS_PER_DEGREE,
          (row + 1) / ROWS_PER_DEGREE,
        ),
        lon: clamp(
          center.lon,
          column * COLUMN_DEGREES,
          (column + 1) * COLUMN_DEGREES,
        ),
      };
      const km = distanceKm(center, nearest);

      if (km <= radiusKm) found.push({ square: `${row}_${column}`, km });
    }
  }

  const own = `${Math.floor(center.lat * ROWS_PER_DEGREE)}_${Math.floor(center.lon / COLUMN_DEGREES)}`;
  const byDistance = found
    .sort((a, b) => a.km - b.km)
    .map(({ square }) => square);

  // On a border the neighbour is no farther than its own square.
  return [own, ...byDistance.filter((square) => square !== own)];
}
