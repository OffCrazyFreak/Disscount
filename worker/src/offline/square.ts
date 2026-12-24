// About 11 by 11 km in Croatia. The phone cuts the map the same way, so a change here needs a new form of the files.
const ROWS_PER_DEGREE = 10;
const COLUMN_DEGREES = 0.14;

/** The name of the fixed square a position falls in, such as "458_114". */
export function squareOf(lat: number, lon: number): string {
  return `${Math.floor(lat * ROWS_PER_DEGREE)}_${Math.floor(lon / COLUMN_DEGREES)}`;
}
