import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DuckDBInstance } from "@duckdb/node-api";
import { afterAll, describe, expect, it } from "vitest";

import { readCsv } from "./sql.js";

const dir = mkdtempSync(join(tmpdir(), "read-csv-"));

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("readCsv", () => {
  it("keeps a quoted comma that comes after the sniffer's sample", async () => {
    const path = join(dir, "product-map.csv");
    const plain = Array.from({ length: 25_000 }, (_, i) => `${i},${i},k${i}`);

    writeFileSync(
      path,
      [
        "code,id,key",
        ...plain,
        '"15X15, 20X20",25000,"shop:15X15, 20X20"',
      ].join("\n"),
    );

    const duck = await (await DuckDBInstance.create(":memory:")).connect();
    const reader = await duck.runAndReadAll(
      `SELECT code, id, key FROM ${readCsv(path)} WHERE id = '25000'`,
    );

    expect(reader.getRowObjectsJson()).toEqual([
      { code: "15X15, 20X20", id: "25000", key: "shop:15X15, 20X20" },
    ]);
    duck.closeSync();
  });
});
