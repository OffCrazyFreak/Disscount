import { readFile } from "node:fs/promises";

import type pg from "pg";

import { cleanUpstreamAddress } from "./address-key.js";
import { readStores } from "./pin-repository.js";
import { storeKey } from "./store-key.js";

// Today's map pins and cijene.dev's phones, exported once from the web app's directory on 2026-12-13 (issue #867);
// the build copies the folder.
const SEED_FILE = new URL("./seed/store-pins.tsv", import.meta.url);

interface ISeedRow {
  chain: string;
  code: string;
  pin: {
    lat: number;
    lon: number;
    source: string;
    precision: string | null;
  } | null;
  address: string;
  phone: string | null;
}

function parseSeed(text: string): ISeedRow[] {
  return text
    .split("\n")
    .slice(1)
    .filter(Boolean)
    .map((line) => {
      const [
        chain = "",
        code = "",
        lat,
        lon,
        source,
        precision,
        address = "",
        phone,
      ] = line.split("\t");

      return {
        chain,
        code,
        pin: source
          ? {
              lat: Number(lat),
              lon: Number(lon),
              source,
              precision: precision || null,
            }
          : null,
        address,
        phone: phone || null,
      };
    });
}

/** Once per environment, while no store has a pin; a store whose address changed since the export waits for a lookup. */
export async function seedPins(pool: pg.Pool): Promise<number> {
  const pinned = await pool.query(
    "SELECT 1 FROM prices.store WHERE pin_source IS NOT NULL LIMIT 1",
  );

  if (pinned.rowCount) return 0;

  const stores = new Map(
    (await readStores(pool)).map((store) => [
      storeKey(store.chain, store.code),
      store,
    ]),
  );
  const rows = parseSeed(await readFile(SEED_FILE, "utf8"));
  const pins = rows.filter(
    (row) =>
      row.pin !== null &&
      cleanUpstreamAddress(
        stores.get(storeKey(row.chain, row.code))?.address ?? null,
      ) === row.address,
  );
  const phones = rows.filter((row) => row.phone !== null);

  await pool.query(
    `UPDATE prices.store s SET phone = p.phone
     FROM unnest($1::text[], $2::text[], $3::text[]) AS p(chain, code, phone), prices.chain c
     WHERE c.code = p.chain AND s.chain_id = c.id AND s.code = p.code AND s.phone IS NULL`,
    [
      phones.map((row) => row.chain),
      phones.map((row) => row.code),
      phones.map((row) => row.phone),
    ],
  );

  const result = await pool.query(
    `UPDATE prices.store s
     SET lat = p.lat, lon = p.lon, pin_source = p.source, pin_precision = p.precision, pin_address = p.address,
         pinned_at = now()
     FROM unnest($1::text[], $2::text[], $3::float8[], $4::float8[], $5::text[], $6::text[], $7::text[])
          AS p(chain, code, lat, lon, source, precision, address),
          prices.chain c
     WHERE c.code = p.chain AND s.chain_id = c.id AND s.code = p.code AND s.pin_source IS NULL`,
    [
      pins.map((row) => row.chain),
      pins.map((row) => row.code),
      pins.map((row) => row.pin!.lat),
      pins.map((row) => row.pin!.lon),
      pins.map((row) => row.pin!.source),
      pins.map((row) => row.pin!.precision),
      pins.map((row) => row.address),
    ],
  );

  return result.rowCount ?? 0;
}
