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
      const columns = header.replace(/^\uFEFF/, "").split(",");

      parts.push(
        file,
        ...columns
          .map((column) => column.replaceAll('"', "").trim())
          .filter(Boolean)
          .map((column) => `${file}: ${column}`),
      );
    }

    inventory[chain] = parts;
  }

  return inventory;
}
