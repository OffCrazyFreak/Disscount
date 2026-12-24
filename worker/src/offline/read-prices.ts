import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { DuckDBConnection } from "@duckdb/node-api";
import type pg from "pg";

import { copyQueryOut, toCsv } from "../db/copy.js";
import { readCsv } from "../import/sql.js";

import type { IOfflineCatalogue } from "./catalogue.js";
import { ChainBlock, type IProductPrices } from "./format/encode-prices.js";

// A linked code counts as its main product, as every online answer does.
const PRODUCTS = `
  SELECT cp.id AS cp, coalesce(main.id, p.id) AS product
  FROM prices.chain_product cp
  JOIN prices.product p ON p.id = cp.product_id
  LEFT JOIN catalogue.current_link l ON l.member_key = p.key
  LEFT JOIN prices.product main ON main.key = l.product_key`;

// The prices Postgres shows, read from the worker's own copy so the database keeps its memory for shoppers. A store
// that sells the product under two codes comes with the cheaper one first, as online.
const PRICES = `
  SELECT t.square, t.chain, p.product, t.slot, s.price, coalesce(s.special, 0) AS special
  FROM state s JOIN offline_product p ON p.cp = s.cp JOIN offline_store t ON t.id = s.store
  WHERE NOT s.suspect AND s.available IS DISTINCT FROM false AND s.price IS NOT NULL
  ORDER BY t.square, t.chain, p.product, t.slot, least(s.price, coalesce(nullif(s.special, 0), s.price)), s.cp`;

type PriceRow = [
  square: string,
  chain: string,
  product: number,
  slot: number,
  price: number,
  special: number,
];

async function loadLookups(
  pool: pg.Pool,
  duck: DuckDBConnection,
  catalogue: IOfflineCatalogue,
  tmpDir: string,
) {
  const products = join(tmpDir, "offline-products.csv");
  const stores = join(tmpDir, "offline-stores.csv");
  const client = await pool.connect();

  try {
    await copyQueryOut(client, PRODUCTS, products);
  } finally {
    client.release();
  }

  await writeFile(
    stores,
    toCsv([
      ["id", "square", "chain", "slot"],
      ...catalogue.stores.map(({ id, square, chain, slot }) => [
        id,
        square,
        chain,
        slot,
      ]),
    ]),
  );
  await duck.run(
    `CREATE OR REPLACE TEMP TABLE offline_product AS SELECT cp::INTEGER AS cp, product::INTEGER AS product FROM ${readCsv(products)}`,
  );
  await duck.run(
    `CREATE OR REPLACE TEMP TABLE offline_store AS SELECT id::INTEGER AS id, square, chain, slot::INTEGER AS slot FROM ${readCsv(stores)}`,
  );
}

function storeLists(catalogue: IOfflineCatalogue): Map<string, string[]> {
  const lists = new Map<string, string[]>();

  for (const { square, chain, code } of catalogue.stores) {
    const list = `${square} ${chain}`;

    lists.set(list, [...(lists.get(list) ?? []), code]);
  }

  return lists;
}

export interface ISquarePrices {
  square: string;
  chains: ChainBlock[];
}

/** Every square's prices, one square in memory at a time. */
export async function* readSquares(
  pool: pg.Pool,
  duck: DuckDBConnection,
  catalogue: IOfflineCatalogue,
  tmpDir: string,
): AsyncGenerator<ISquarePrices> {
  await loadLookups(pool, duck, catalogue, tmpDir);

  const lists = storeLists(catalogue);
  const result = await duck.stream(PRICES);
  let current: ISquarePrices | undefined;
  let chain: ChainBlock | undefined;
  let product: IProductPrices | undefined;

  function closeProduct() {
    if (product) chain!.add(product);
    product = undefined;
  }

  for await (const rows of result.yieldRows()) {
    for (const [square, code, id, slot, price, special] of rows as PriceRow[]) {
      const isNewSquare = current?.square !== square;
      const isNewChain = isNewSquare || chain?.header.code !== code;

      if (isNewChain || product?.id !== id) closeProduct();

      if (isNewSquare) {
        if (current) yield current;

        current = { square, chains: [] };
      }

      if (isNewChain) {
        chain = new ChainBlock({
          code,
          date: catalogue.chainDates.get(code) ?? "",
          stores: lists.get(`${square} ${code}`)!,
        });
        current!.chains.push(chain);
      }

      product ??= { id, stores: [], prices: [], specials: [] };

      if (product.stores.at(-1) === slot) continue;

      product.stores.push(slot);
      product.prices.push(price);
      product.specials.push(special);
    }
  }

  closeProduct();
  if (current) yield current;
}
