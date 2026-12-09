import { createReadStream } from "node:fs";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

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

  await pipeline(createReadStream(path), withoutNulBytes(), stream);
}

// Postgres text cannot hold a NUL byte, and chains send them: KTC filled product brands with NUL bytes on 2026-06-10.
function withoutNulBytes() {
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      done(
        null,
        chunk.includes(0) ? chunk.filter((byte) => byte !== 0) : chunk,
      );
    },
  });
}

export async function copyQueryOut(
  client: pg.PoolClient,
  query: string,
  path: string,
) {
  const stream = client.query(
    copyTo(`COPY (${query}) TO STDOUT (FORMAT csv, HEADER true)`),
  );

  await pipeline(stream, createWriteStream(path));
}
