import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { scanChain } from "./scan.js";

const PRICES =
  "store_id,product_id,price,unit_price,best_price_30,anchor_price,special_price,available,special_sale_type,anchor_price_date";

let dir: string;
let instance: DuckDBInstance;
let connection: DuckDBConnection;

async function chainFiles(chain: string, files: Record<string, string>) {
  await mkdir(join(dir, chain), { recursive: true });

  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(dir, chain, `${name}.csv`), text);
  }
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "scan-"));
  instance = await DuckDBInstance.create(":memory:");
  connection = await instance.connect();
});

afterAll(async () => {
  connection.closeSync();
  instance.closeSync();
  await rm(dir, { recursive: true, force: true });
});

describe("scanChain", () => {
  it("finds nothing in clean files", async () => {
    await chainFiles("clean", {
      products:
        "product_id,barcode,name,brand,category,unit,quantity\nP1,3850000000001,KRUH,X,,kom,1\n",
      prices: `${PRICES}\nS1,P1,1.20,,,,,1,,\n`,
    });

    expect(await scanChain(connection, dir, "clean")).toEqual([]);
  });

  it("lists NUL bytes, prices of millions and shifted rows with examples", async () => {
    await chainFiles("broken", {
      products:
        "product_id,barcode,name,brand,category,unit,quantity\nP1,3850000000001,KRUH,\0\0,,kom,1\nP2,,452.       769.00,,,,\n",
      prices:
        [
          PRICES,
          "S1,P1,20745288.00,4.99,,,,1,,",
          "S1,P2,1.00,,,,30000000.00,1,,",
          "S1,P3,abc,,,,,1,,",
          "S1,P4,1.00,,30000000.00,,,1,,",
          "S1,P5,1.00,,,,10000000000000000000.00,1,,",
        ].join("\n") + "\n",
    });

    const findings = await scanChain(connection, dir, "broken");

    expect(
      findings.map(({ file, kind, rows }) => `${file} ${kind} ${rows}`),
    ).toEqual([
      "products nul_bytes 1",
      "prices price_not_a_number 2",
      "prices over_integer_cents 2",
      "prices over_cap 2",
      "products name_is_a_number 1",
    ]);
    expect(findings[0]!.examples[0]).toContain("\\0\\0");
  });

  it("judges an older file without a special price column", async () => {
    await chainFiles("old", {
      prices:
        "store_id,product_id,price,unit_price,best_price_30,anchor_price\nS1,P1,150000.00,,,\n",
    });

    const findings = await scanChain(connection, dir, "old");

    expect(findings.map(({ file, kind }) => `${file} ${kind}`)).toEqual([
      "prices over_cap",
    ]);
  });

  it("reads headers in any case, skips checks a file lacks the column for and counts a NUL byte once", async () => {
    await chainFiles("odd", {
      stores:
        "store_id,type,address,city,zipcode\nS1,mali,Ulica\0 1,Zagreb,10000\n",
      products: "product_id,barcode,brand\nP1,3850000000001,X\n",
      prices:
        "STORE_ID,PRODUCT_ID,Price,Special_Price\nS1,P1,1.20\0,150000.00\nS1,P2,7,\n",
    });

    const findings = await scanChain(connection, dir, "odd");

    expect(
      findings.map(({ file, kind, rows }) => `${file} ${kind} ${rows}`),
    ).toEqual([
      "stores nul_bytes 1",
      "prices nul_bytes 1",
      "prices over_cap 1",
    ]);
  });

  it("reports a file DuckDB cannot read once", async () => {
    await chainFiles("unreadable", { prices: `${PRICES}\nS1,"P1,1.20\n` });

    const findings = await scanChain(connection, dir, "unreadable");

    expect(findings.map(({ file, kind }) => `${file} ${kind}`)).toEqual([
      "prices unreadable",
    ]);
  });
});
