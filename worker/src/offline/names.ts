import type pg from "pg";

// Below this many squares a product's name goes into the squares' own files; measured on 2026-12-24 as the smallest
// download for one town.
const SHARED_FROM_SQUARES = 8;

export interface INameGroups {
  shared: number[];
  squares: Map<string, number[]>;
}

/** Names every phone needs go into one shared file, the others into the files of the squares that sell them. */
export function groupNames(soldIn: Map<string, Int32Array>): INameGroups {
  const squares = new Map<number, number>();

  for (const ids of soldIn.values()) {
    for (const id of ids) squares.set(id, (squares.get(id) ?? 0) + 1);
  }

  return {
    shared: [...squares].flatMap(([id, count]) =>
      count >= SHARED_FROM_SQUARES ? [id] : [],
    ),
    squares: new Map(
      [...soldIn].map(([square, ids]) => [
        square,
        [...ids].filter((id) => squares.get(id)! < SHARED_FROM_SQUARES),
      ]),
    ),
  };
}

/** Products a phone would find no name for in the week's files: new ones, and ones new to a square. */
export function missingNames(
  soldIn: Map<string, Int32Array>,
  written: INameGroups,
): number[] {
  const shared = new Set(written.shared);
  const missing = new Set<number>();

  for (const [square, ids] of soldIn) {
    const own = new Set(written.squares.get(square));

    for (const id of ids) {
      if (!shared.has(id) && !own.has(id)) missing.add(id);
    }
  }

  return [...missing];
}

/** Each product's other barcodes, as one text per main product. */
export async function otherBarcodes(
  pool: pg.Pool,
): Promise<Map<number, string>> {
  const { rows } = await pool.query<{ id: number; others: string }>(
    `SELECT p.id, string_agg(l.member_key, ' ' ORDER BY l.member_key) AS others
     FROM catalogue.current_link l JOIN prices.product p ON p.key = l.product_key GROUP BY p.id`,
  );

  return new Map(rows.map(({ id, others }) => [id, others]));
}

/** Sold products that gained or lost a barcode since the week's files, which must be named again. */
export function relinked(
  now: Map<number, string>,
  before: Map<number, string>,
  soldIn: Map<string, Int32Array>,
): number[] {
  const changed = new Set(
    [...now.keys(), ...before.keys()].filter(
      (id) => now.get(id) !== before.get(id),
    ),
  );

  return [...soldIn.values()].flatMap((ids) =>
    [...ids].filter((id) => changed.has(id)),
  );
}

// The product's other barcodes get a line of their own, without a name but with its main one. In byte order, which the
// phone searches by halves.
const NAMES = `
  SELECT * FROM (
    SELECT p.id, p.key, coalesce(s.name, p.key) AS name, s.brand, trim_scale(s.size_amount)::text AS amount,
           s.size_unit AS unit
    FROM prices.product p LEFT JOIN prices.search_product s ON s.key = p.key
    WHERE p.id = ANY($1::int[])
    UNION ALL
    SELECT p.id, l.member_key, NULL, p.key, NULL, NULL
    FROM prices.product p JOIN catalogue.current_link l ON l.product_key = p.key
    WHERE p.id = ANY($1::int[])
  ) barcodes ORDER BY key COLLATE "C"`;

interface INameRow {
  id: number;
  key: string;
  name: string | null;
  brand: string | null;
  amount: string | null;
  unit: string | null;
}

// A tab or line break inside a name would shift every field after it.
function cell(text: string | null): string {
  return (text ?? "").replace(/[\t\r\n]+/g, " ");
}

/** A line per barcode: the step from the last line's product id, the barcode, name, brand, amount and unit. */
export async function namesFile(
  pool: pg.Pool,
  ids: number[],
): Promise<Uint8Array> {
  const { rows } = await pool.query<INameRow>(NAMES, [ids]);
  const lines = rows.map(({ id, key, name, brand, amount, unit }, n) =>
    [id - (rows[n - 1]?.id ?? 0), ...[key, name, brand, amount, unit].map(cell)]
      .join("\t")
      .trimEnd(),
  );

  return new TextEncoder().encode(lines.join("\n"));
}
