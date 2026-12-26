import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGzip } from "node:zlib";

import type pg from "pg";
import { from as copyFrom, to as copyTo } from "pg-copy-streams";
import { createWriteStream } from "node:fs";

type Cell = string | number | boolean | null;

function csvCell(value: Cell): string {
  if (value === null) {
    return "";
  }

  const text = String(value);

  return /[",\n\r]/.test(text) || text === ""
    ? `"${text.replaceAll('"', '""')}"`
    : text;
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((row) => row.map(csvCell).join(",") + "\n").join("");
}

export async function copyFileIn(
  client: pg.PoolClient,
  table: string,
  columns: string[],
  path: string,
) {
  const stream = client.query(
    copyFrom(
      `COPY ${table} (${columns.join(", ")}) FROM STDIN (FORMAT csv, HEADER true)`,
    ),
  );

  await pipeline(createReadStream(path), stream);
}

export async function copyQueryOut(
  client: pg.PoolClient,
  query: string,
  path: string,
): Promise<number> {
  const stream = client.query(
    copyTo(`COPY (${query}) TO STDOUT (FORMAT csv, HEADER true)`),
  );

  const file = createWriteStream(path);

  if (path.endsWith(".gz")) await pipeline(stream, createGzip(), file);
  else await pipeline(stream, file);

  return stream.rowCount;
}
