import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";

import type { Inventory } from "./inventory.js";

async function firstLine(path: string): Promise<string> {
  const input = createReadStream(path, "utf8");
  const lines = createInterface({ input });

  try {
    for await (const line of lines) return line;

    return "";
  } finally {
    lines.close();
    input.destroy();
  }
}

/** Per chain, every file and every column of it, as "prices.csv" and "prices.csv: price". */
export async function priceFileColumns(
  csvDir: string,
  chains: string[],
): Promise<Inventory> {
  const inventory: Inventory = {};

  for (const chain of chains) {
    const files = (await readdir(join(csvDir, chain))).sort();
    const parts: string[] = [];

    for (const file of files) {
      const header = await firstLine(join(csvDir, chain, file));
      const columns = header
        .replace(/^\uFEFF/, "")
        .split(",")
        .map((column) => column.replaceAll('"', "").trim())
        .filter(Boolean);

      // An empty file counts as missing.
      if (columns.length > 0) {
        parts.push(file, ...columns.map((column) => `${file}: ${column}`));
      }
    }

    inventory[chain] = parts;
  }

  return inventory;
}

function fileOf(part: string): string {
  return part.split(": ", 1)[0]!;
}

/** A chain without one of its files today keeps the parts seen before, unless the file is gone from every chain. */
export function withMissingFiles(
  seen: Inventory,
  current: Inventory,
): Inventory {
  const present = new Set(Object.values(current).flat());

  return Object.fromEntries(
    Object.entries(current).map(([chain, parts]) => {
      const before = Object.hasOwn(seen, chain) ? seen[chain]! : [];
      const missing = before.filter(
        (part) => present.has(fileOf(part)) && !parts.includes(fileOf(part)),
      );

      return [chain, [...parts, ...missing]];
    }),
  );
}
