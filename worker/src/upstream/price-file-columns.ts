import { open, readdir } from "node:fs/promises";
import { join } from "node:path";

import { log } from "../log.js";
import type { Inventory } from "./inventory.js";

// Real headers are under 300 bytes; reading a whole file without line breaks could use up the worker's memory.
const HEADER_LIMIT_BYTES = 64 * 1024;

/** Null when the first line does not end where a header should. */
async function readHeader(path: string): Promise<string | null> {
  const file = await open(path);

  try {
    const { buffer, bytesRead } = await file.read({
      buffer: Buffer.alloc(HEADER_LIMIT_BYTES),
      position: 0,
    });
    const text = buffer.toString("utf8", 0, bytesRead);
    const end = text.search(/\r?\n/);

    if (end >= 0) return text.slice(0, end);

    return bytesRead < HEADER_LIMIT_BYTES ? text : null;
  } finally {
    await file.close();
  }
}

function toColumns(header: string): string[] {
  return header
    .replace(/^\uFEFF/, "")
    .split(",")
    .map((column) => column.replaceAll('"', "").trim())
    .filter(Boolean);
}

/** Every file and every column of it, as "prices.csv" and "prices.csv: price"; null when a header is unreadable. */
async function chainParts(chainDir: string): Promise<string[] | null> {
  const parts: string[] = [];

  for (const file of (await readdir(chainDir)).sort()) {
    const header = await readHeader(join(chainDir, file));
    if (header == null) return null;

    const columns = toColumns(header);

    // An empty file counts as missing.
    if (columns.length > 0) {
      parts.push(file, ...columns.map((column) => `${file}: ${column}`));
    }
  }

  return parts;
}

/** Per chain what its files hold, without the chains whose files cannot be read. */
export async function priceFileColumns(
  csvDir: string,
  chains: string[],
): Promise<Inventory> {
  const inventory: Inventory = {};

  for (const chain of chains) {
    const parts = await chainParts(join(csvDir, chain));

    if (parts) inventory[chain] = parts;
    else log.warn("a price file has no readable header", { chain });
  }

  return inventory;
}
