import { readFile } from "node:fs/promises";

import type pg from "pg";

import { cleanUpstreamAddress } from "./address-key.js";
import {
  createPinRepository,
  readStores,
  type IStoreRow,
} from "./pin-repository.js";
import { storeKey } from "./store-key.js";
import type { LocationSource } from "./store-location-types.js";

// Stores no lookup could place, each checked against two sources by hand (issue #261); the build copies the folder.
const CHECKED_FILE = new URL("./seed/checked-pins.tsv", import.meta.url);

export interface ICheckedStore {
  chain: string;
  code: string;
  /** Null where only the address was confirmed. */
  pin: { lat: number; lon: number; source: LocationSource } | null;
  address: string;
  city: string;
  zipcode: string;
}

function parseCheckedStores(text: string): ICheckedStore[] {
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
        address = "",
        city = "",
        zipcode = "",
      ] = line.split("\t");

      return {
        chain,
        code,
        pin: source
          ? {
              lat: Number(lat),
              lon: Number(lon),
              source: source as LocationSource,
            }
          : null,
        address,
        city,
        zipcode,
      };
    });
}

export async function readCheckedStores(): Promise<ICheckedStore[]> {
  return parseCheckedStores(await readFile(CHECKED_FILE, "utf8"));
}

// Some price files carry no address at all (Müller's), and the import keeps a filled column when a file's is empty.
async function fillAddresses(pool: pg.Pool, rows: ICheckedStore[]) {
  await pool.query(
    `UPDATE prices.store s SET address = p.address, city = nullif(p.city, ''), zipcode = nullif(p.zipcode, '')
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[]) AS p(chain, code, address, city, zipcode),
          prices.chain c
     WHERE c.code = p.chain AND s.chain_id = c.id AND s.code = p.code AND coalesce(s.address, '') = ''`,
    [
      rows.map((row) => row.chain),
      rows.map((row) => row.code),
      rows.map((row) => row.address),
      rows.map((row) => row.city),
      rows.map((row) => row.zipcode),
    ],
  );
}

/** A checked pin replaces a missing one or a geocoder's guess, never a register, chain or hand-placed pin. */
function takesPin(store: IStoreRow, pin: NonNullable<ICheckedStore["pin"]>) {
  if (store.pinSource === null) return true;

  const isGuess =
    store.pinSource === "geoapify" || store.pinSource === "nominatim";

  return isGuess && (store.lat !== pin.lat || store.lon !== pin.lon);
}

/** Runs every worker run; a store whose address the chain has since changed is left to the lookups. */
export async function applyCheckedPins(
  pool: pg.Pool,
  rows: ICheckedStore[],
): Promise<number> {
  await fillAddresses(pool, rows);

  const stores = new Map(
    (await readStores(pool)).map((store) => [
      storeKey(store.chain, store.code),
      store,
    ]),
  );
  const repository = createPinRepository(pool);
  let pinned = 0;

  for (const { chain, code, pin, address } of rows) {
    const store = stores.get(storeKey(chain, code));
    const current = cleanUpstreamAddress(store?.address ?? null);

    if (!pin || !store || current !== cleanUpstreamAddress(address)) continue;
    if (!takesPin(store, pin)) continue;

    await repository.save(
      { chain, code, address: current },
      { ...pin, precision: "building" },
    );
    pinned += 1;
  }

  return pinned;
}
