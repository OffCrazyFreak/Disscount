import type pg from "pg";

import { squareOf } from "./square.js";

export interface IOfflineStore {
  id: number;
  chain: string;
  code: string;
  square: string;
  /** Its place in the chain's store list for the square */
  slot: number;
}

/** What every offline file is built from besides the prices themselves. */
export interface IOfflineCatalogue {
  /** Changes when prices were rebuilt from storage, which numbers every product anew */
  ids: string;
  stores: IOfflineStore[];
  chainDates: Map<string, string>;
}

// Products are only ever added, so the first ones tell two numberings apart.
const IDS = `
  SELECT left(md5(string_agg(id || ':' || key, ',' ORDER BY id)), 12) AS ids
  FROM (SELECT id, key FROM prices.product ORDER BY id LIMIT 1000) first`;

const STORES = `
  SELECT s.id, c.code AS chain, s.code, s.lat, s.lon
  FROM prices.store s JOIN prices.chain c ON c.id = s.chain_id
  WHERE s.lat IS NOT NULL ORDER BY c.code, s.code`;

const CHAIN_DATES = `
  SELECT c.code AS chain, to_char(max(d.data_date), 'YYYY-MM-DD') AS date
  FROM prices.chain_day d JOIN prices.chain c ON c.id = d.chain_id GROUP BY c.code`;

interface IStoreRow {
  id: number;
  chain: string;
  code: string;
  lat: number;
  lon: number;
}

// In the order of their codes, so a store keeps its place from day to day and a day's change stays small.
function placeStores(rows: IStoreRow[]): IOfflineStore[] {
  const taken = new Map<string, number>();

  return rows.map(({ id, chain, code, lat, lon }) => {
    const square = squareOf(lat, lon);
    const list = `${square} ${chain}`;
    const slot = taken.get(list) ?? 0;

    taken.set(list, slot + 1);

    return { id, chain, code, square, slot };
  });
}

export async function productNumbering(pool: pg.Pool): Promise<string> {
  const result = await pool.query<{ ids: string | null }>(IDS);

  return result.rows[0]!.ids ?? "";
}

export async function readCatalogue(
  pool: pg.Pool,
  ids: string,
): Promise<IOfflineCatalogue> {
  const stores = (await pool.query<IStoreRow>(STORES)).rows;
  const dates = await pool.query<{ chain: string; date: string }>(CHAIN_DATES);

  return {
    ids,
    stores: placeStores(stores),
    chainDates: new Map(dates.rows.map(({ chain, date }) => [chain, date])),
  };
}
