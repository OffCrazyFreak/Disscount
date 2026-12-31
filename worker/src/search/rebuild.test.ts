import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fixtureArchive } from "../../test/archive.js";
import { createMemoryStore } from "../../test/memory-store.js";
import { groupPrices } from "../../test/group-prices.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { archiveVersion, runDeps } from "../../test/run-deps.js";
import { runOnce } from "../run.js";
import { publishCatalogue } from "../catalogue/publish.js";
import { SIZE_VERSION } from "../catalogue/names/size-products.js";
import { PREVIOUS_TAXONOMY, TAXONOMY } from "../catalogue/taxonomy.js";
import { namesFile } from "../offline/names.js";
import { writeFile } from "node:fs/promises";
import { exportNames } from "../catalogue/names/release/export-names.js";
import {
  readRelease,
  publishNames,
  shownNames,
  unpublishNames,
} from "../catalogue/names/release/publish-names.js";
import { checkAnswer } from "../catalogue/names/nightly/check-answer.js";
import { keepsDetails } from "./title-facts.js";
import { rebuildSearch, refreshSearch } from "./rebuild.js";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let workDir: string;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  workDir = await mkdtemp(join(tmpdir(), "worker-search-"));
  await pool.query(`
      INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, model, labelled_on)
      VALUES ('3850000000001', '3', 'bread', 'haiku', 'test', '2026-12-11');
      INSERT INTO catalogue.product_link (member_key, product_key, method, from_day)
      VALUES ('alpha:P2', '3850000000001', 'owner', '2026-12-12');
    `);

  await runOnce(
    runDeps({
      pool,
      workDir,
      today: "2026-12-01",
      archives: [archiveVersion("2026-12-01")],
      zip: await fixtureArchive("day1"),
      store: createMemoryStore(),
    }),
  );
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

afterAll(async () => {
  await rm(workDir, { recursive: true, force: true });
});

async function rows() {
  const result = await pool.query<{ row: string }>(`
    SELECT concat_ws(' | ', key, name, coalesce(type_id, '-'), coalesce(aisle_id, '-'), type_sure, cardinality(chain_ids),
                     min_cents, document::text) AS row
    FROM prices.search_product ORDER BY key`);

  return result.rows.map(({ row }) => row);
}

describe("the search table", { timeout: 120_000 }, () => {
  it("holds each priced product once, under its main key, with its type, after an import", async () => {
    const searched = await rows();

    // The linked milk joins the bread's row, whose label gives the type and aisle.
    expect(searched).toEqual([
      "3850000000001 | Mlijeko | bread | bakery | t | 1 | 99 | 'kruh' 'mlijeko' 'x' 'y'",
    ]);

    const hits = await pool.query<{ key: string; chains: unknown }>(
      "SELECT key, chains FROM prices.search_hit",
    );

    // One entry for the chain, over both of its linked codes.
    expect(hits.rows).toEqual([
      {
        key: "3850000000001",
        chains: [
          expect.objectContaining({
            chain: "alpha",
            min_cents: 99,
            price_date: "2026-12-01",
          }),
        ],
      },
    ]);

    const words = await pool.query<{ word: string }>(
      "SELECT word FROM prices.search_word ORDER BY word",
    );

    expect(words.rows.map(({ word }) => word)).toContain("mlijeko");
  });

  it("keeps products of one type together, those in most chains first, and lists the variants apart", async () => {
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('T1'), ('T2'), ('T3'), ('T4');
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, first_seen)
      SELECT c.id, p.key, p.id, p.key, 'Sir bez laktoze ' || p.key, '2026-12-01'
      FROM prices.product p JOIN prices.chain c ON c.code = 'alpha' OR p.key = 'T3' WHERE p.key LIKE 'T_';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, (SELECT min(s.id) FROM prices.store s WHERE s.chain_id = cp.chain_id), 100, '2026-12-01'
      FROM prices.chain_product cp WHERE cp.code LIKE 'T_';
      INSERT INTO catalogue.product_label (product_key, taxonomy_version, type_id, source, model, labelled_on)
      SELECT key, '3', type, 'haiku', 'test', '2026-12-11'
      FROM (VALUES ('T1', 'milk'), ('T2', 'bread'), ('T3', 'milk')) AS label(key, type)`);
    await groupPrices(pool);
    await refreshSearch(pool);

    const stored = await pool.query<{ key: string }>(
      "SELECT key FROM prices.search_product WHERE key LIKE 'T_' ORDER BY ctid",
    );
    const variants = await pool.query<{ variant: string }>(
      'SELECT variant FROM prices.search_variant ORDER BY variant COLLATE "C"',
    );

    expect(stored.rows.map(({ key }) => key)).toEqual(["T2", "T3", "T1", "T4"]);
    expect(variants.rows).toEqual([
      { variant: "@claims-v1" },
      { variant: "bez laktoz" },
    ]);
  });

  it("marks a variant the shown name leaves out once two chains' titles name it", async () => {
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('G1'), ('G2'), ('G3');
      INSERT INTO prices.chain (code, first_seen) VALUES ('third', '2026-12-01');
      INSERT INTO prices.store (chain_id, code, first_seen)
      SELECT id, 'third-1', '2026-12-01' FROM prices.chain WHERE code = 'third';
      INSERT INTO prices.chain_product (chain_id, code, product_id, barcode, name, first_seen)
      SELECT c.id, p.key, p.id, p.key,
             CASE WHEN c.code = 'third' THEN 'Kruh bijeli šnite, dugi naziv 300g'
                  WHEN p.key = 'G1' OR c.code = 'alpha' THEN 'Kruh bez glutena'
                  WHEN p.key = 'G3' THEN 'Gluten free bread'
                  ELSE 'Kruh bijeli' END, '2026-12-01'
      FROM prices.product p JOIN prices.chain c ON c.code IN ('alpha', 'beta', 'third') WHERE p.key LIKE 'G_';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, (SELECT min(s.id) FROM prices.store s WHERE s.chain_id = cp.chain_id), 100, '2026-12-01'
      FROM prices.chain_product cp WHERE cp.code LIKE 'G_'`);
    await groupPrices(pool);
    await refreshSearch(pool);

    const found = await pool.query<{ key: string; variants: string[] }>(
      "SELECT key, variants FROM prices.search_product WHERE key LIKE 'G_' ORDER BY key",
    );

    expect(found.rows).toEqual([
      { key: "G1", variants: ["bez glutena"] },
      { key: "G2", variants: [] },
      { key: "G3", variants: ["bez glutena"] },
    ]);
  });

  it("indexes explicit title claims and drops a cached claim when a chain contradicts it", async () => {
    await pool.query(`
      INSERT INTO prices.product (key)
      VALUES ('CLAIM1'), ('CLAIM2'), ('CLAIM3'), ('CLAIM4'), ('CLAIM5'), ('CLAIM6'), ('CLAIM7'), ('CLAIM8'), ('CLAIM9'), ('CLAIMA'), ('CLAIMB'), ('CLAIMC'), ('CLAIMD');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT c.id, p.key || '-' || v.slot, p.id, v.name, '2026-12-01'
      FROM (VALUES
        ('CLAIM1', 'alpha', 'a', 'Bezalkoholno i beskofeinsko piće bezglutensko, bezlaktozno i besšećerno'),
        ('CLAIM2', 'alpha', 'a', 'Vegan drink, alcohol-free, caffeine-free, gluten-free, lactosefree, sugarfree'),
        ('CLAIM3', 'alpha', 'a', 'Sok bez dodanog šećera'),
        ('CLAIM3', 'beta', 'b', 'Contains sugar'),
        ('CLAIM4', 'alpha', 'a', 'Brašno s glutenom, kavino zrno bez ljuske'),
        ('CLAIM4', 'beta', 'b', 'Gluten, laktoza, kofein, alkohol, šećer'),
        ('CLAIM5', 'alpha', 'a', 'Bez šećera'),
        ('CLAIM5', 'alpha', 'b', 'Sugar-free'),
        ('CLAIM5', 'beta', 'c', 'Čokoladni desert s lješnjacima i keksom'),
        ('CLAIM6', 'alpha', 'a', 'Sok bez šećera'),
        ('CLAIM6', 'beta', 'b', 'Zero sugar'),
        ('CLAIM7', 'alpha', 'a', 'Drink without sugar alcohols, decaffeinated'),
        ('CLAIM7', 'beta', 'b', 'Fruit drink, zero sugar added'),
        ('CLAIM8', 'alpha', 'a', 'Piće bez kofeina, s kofeinom i bez dodanog šećera, s dodanim šećerom'),
        ('CLAIM9', 'alpha', 'a', 'Čokoladni desert, bez'),
        ('CLAIM9', 'beta', 'b', 'Šećera, kakao'),
        ('CLAIMA', 'alpha', 'a', 'Ketchup bez dod.šeć.spar 615 g'),
        ('CLAIMC', 'alpha', 'a', 'Maille Moutarde de Dijon'),
        ('CLAIMC', 'beta', 'b', 'Maille Dijon senf'),
        ('CLAIMD', 'alpha', 'a', 'Amora moutarde fine'),
        ('CLAIMB', 'alpha', 'a', 'Ketchup bez dod. šeć. s dodanim šećerom')
      ) AS v(key, chain, slot, name)
      JOIN prices.product p USING (key)
      JOIN prices.chain c ON c.code = v.chain;
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, (SELECT min(s.id) FROM prices.store s WHERE s.chain_id = cp.chain_id), 100, '2026-12-01'
      FROM prices.chain_product cp WHERE cp.code LIKE 'CLAIM%'`);
    await groupPrices(pool);
    await refreshSearch(pool);

    const found = await pool.query<{ key: string; variants: string[] }>(
      "SELECT key, variants FROM prices.search_product WHERE key LIKE 'CLAIM%' ORDER BY key",
    );

    expect(found.rows).toEqual([
      {
        key: "CLAIM1",
        variants: [
          "bez alkohol",
          "bez glutena",
          "bez kofein",
          "bez laktoz",
          "bez secer",
        ],
      },
      {
        key: "CLAIM2",
        variants: [
          "bez alkohol",
          "bez glutena",
          "bez kofein",
          "bez laktoz",
          "bez secer",
          "vegan",
        ],
      },
      { key: "CLAIM3", variants: ["bez dodanog secer"] },
      { key: "CLAIM4", variants: [] },
      { key: "CLAIM5", variants: [] },
      { key: "CLAIM6", variants: ["bez secer"] },
      { key: "CLAIM7", variants: ["bez kofein"] },
      { key: "CLAIM8", variants: [] },
      { key: "CLAIM9", variants: [] },
      { key: "CLAIMA", variants: ["@sauce:ketchup", "bez dodanog secer"] },
      { key: "CLAIMB", variants: ["@sauce:ketchup"] },
      { key: "CLAIMC", variants: ["@sauce:senf"] },
      { key: "CLAIMD", variants: ["@sauce:senf"] },
    ]);

    async function sugarClaim() {
      await refreshSearch(pool);
      const result = await pool.query<{ name: string; variants: string[] }>(
        "SELECT name, variants FROM prices.search_product WHERE key = 'CLAIM6'",
      );
      return result.rows;
    }

    await pool.query(
      "UPDATE prices.chain_product SET name = 'No added sugar' WHERE code = 'CLAIM6-b'",
    );
    expect(await sugarClaim()).toEqual([{ name: "Sok", variants: [] }]);

    await pool.query(
      "UPDATE prices.chain_product SET name = 'Manje šećera' WHERE code = 'CLAIM6-b'",
    );
    expect(await sugarClaim()).toEqual([{ name: "Sok", variants: [] }]);

    const offer = await pool.query(`
      SELECT item->>'name' AS name, item->>'guarded_source' = md5(regexp_replace(lower(cp.name), '(?<![0-9])[^[:alnum:]]+', ' ', 'g')) AS matches
      FROM prices.search_hit h CROSS JOIN LATERAL jsonb_array_elements(h.chains) item
      JOIN prices.chain_product cp ON cp.code = item->>'code'
      WHERE h.key = 'CLAIM6' AND cp.code = 'CLAIM6-a'`);
    expect(offer.rows).toEqual([{ name: "Sok", matches: true }]);

    // A slash separates descriptions. A hyphen can join the words of one claim.
    await pool.query(
      "UPDATE prices.chain_product SET name = 'With / added sugar' WHERE code = 'CLAIM6-b'",
    );
    expect(await sugarClaim()).toEqual([
      { name: "Sok bez šećera", variants: ["bez secer"] },
    ]);

    await pool.query(
      "UPDATE prices.chain_product SET name = 'With - added sugar' WHERE code = 'CLAIM6-b'",
    );
    expect(await sugarClaim()).toEqual([{ name: "Sok", variants: [] }]);

    await pool.query(`UPDATE prices.chain_product SET name = CASE code
      WHEN 'CLAIM6-a' THEN 'Café décaf premium' ELSE 'Contains caffeine' END
      WHERE code IN ('CLAIM6-a','CLAIM6-b')`);
    expect(await sugarClaim()).toEqual([
      { name: "Café premium", variants: [] },
    ]);

    for (const title of ["Bez šećera.", "(Bez šećera)"]) {
      await pool.query(
        `UPDATE prices.chain_product SET name = CASE code
        WHEN 'CLAIM6-a' THEN $1 ELSE 'S šećerom' END
        WHERE code IN ('CLAIM6-a','CLAIM6-b')`,
        [title],
      );
      expect(await sugarClaim()).toEqual([{ name: "CLAIM6", variants: [] }]);
      const offer =
        await pool.query(`SELECT item->>'name' AS name FROM prices.search_hit h
        CROSS JOIN LATERAL jsonb_array_elements(h.chains) item
        WHERE h.key = 'CLAIM6' AND item->>'code' = 'CLAIM6-a'`);
      expect(offer.rows).toEqual([{ name: "CLAIM6" }]);
    }
    for (const title of [
      "Drink no sugar 80 g added mix nuts",
      "Drink no sugar added mix nuts",
    ]) {
      await pool.query(
        `UPDATE prices.chain_product SET name = CASE code
          WHEN 'CLAIM6-a' THEN $1 ELSE 'Contains sugar' END
          WHERE code IN ('CLAIM6-a','CLAIM6-b')`,
        [title],
      );
      expect(await sugarClaim()).toEqual([
        { name: title, variants: ["bez dodanog secer"] },
      ]);
    }

    await pool.query(`
      UPDATE prices.chain_product SET name = 'Sok bez šećera' WHERE code = 'CLAIM6-a';
      UPDATE prices.chain_product SET name = 'Bez glutena' WHERE code = 'CLAIM6-b';
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT (SELECT id FROM prices.chain WHERE code = 'alpha'), 'no-price', product_id, 'Manje šećera, bez glutena', '2026-12-01'
      FROM prices.chain_product WHERE code = 'CLAIM6-b'`);
    expect(await sugarClaim()).toEqual([{ name: "Sok", variants: [] }]);

    await pool.query(
      "UPDATE prices.chain_product SET replaced_on = '2026-12-02' WHERE code = 'no-price'",
    );
    expect(await sugarClaim()).toEqual([
      { name: "Sok bez šećera", variants: ["bez secer"] },
    ]);
  });

  it("uses an unpriced contradiction without showing an extra offer", async () => {
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('7613037084696');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT c.id, 'unpriced-coffee', p.id, 'Nescafe bez glutena', '2026-11-01'
      FROM prices.chain c JOIN prices.product p ON p.key = '7613037084696' WHERE c.code = 'alpha';
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT c.id, 'coffee-' || c.code, p.id, v.name, '2026-12-01'
      FROM (VALUES ('alpha', 'Nescafe bez šećera 125g'), ('beta', 'Capp nes manje šećera 125g')) v(code, name)
      JOIN prices.chain c ON c.code = v.code
      JOIN prices.product p ON p.key = '7613037084696';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, min(s.id), 318, '2026-12-01'
      FROM prices.chain_product cp JOIN prices.store s ON s.chain_id = cp.chain_id
      WHERE cp.code = 'coffee-alpha' GROUP BY cp.id`);
    await groupPrices(pool);
    await refreshSearch(pool);

    const result = await pool.query(`
      SELECT p.name, p.variants, p.min_cents, jsonb_array_length(h.chains) AS offers,
             h.chains->0->>'chain' AS chain, h.chains->0->>'name' AS title, h.chains->0->'min_cents' AS cents
      FROM prices.search_product p JOIN prices.search_hit h USING (key) WHERE key = '7613037084696'`);
    expect(result.rows).toEqual([
      {
        name: "Nescafe 125g",
        variants: [],
        min_cents: 318,
        offers: 1,
        chain: "alpha",
        title: "Nescafe 125g",
        cents: 318,
      },
    ]);

    await pool.query(
      "UPDATE prices.chain_product SET replaced_on = '2026-12-02' WHERE code = 'coffee-alpha'",
    );
    await refreshSearch(pool);
    const retained = await pool.query(`
      SELECT p.key, h.chains->0->>'name' AS title, h.chains->0->'min_cents' AS cents
      FROM prices.search_hit h LEFT JOIN prices.search_product p USING (key)
      WHERE h.key = '7613037084696'`);
    expect(retained.rows).toEqual([
      { key: null, title: "Nescafe 125g", cents: 318 },
    ]);
  });

  it("keeps verified tea weights only for the known tenfold quantity error", async () => {
    await pool.query(`
      INSERT INTO prices.chain (code, first_seen) VALUES ('plodine', '2026-12-01');
      INSERT INTO prices.store (chain_id, code, first_seen)
      SELECT id, 'tea', '2026-12-01' FROM prices.chain WHERE code = 'plodine';
      INSERT INTO prices.product (key) VALUES ('3856025848021'), ('3856025847925'), ('3856025847765'), ('3856025847789'), ('3856025847840'), ('other-tea');
      INSERT INTO prices.chain_product
        (chain_id, code, product_id, barcode, name, unit, quantity, size_source, size_unit, size_amount, sized_version, first_seen)
      SELECT c.id, p.key, p.id, p.key, v.title, 'KOM', v.qty, 'name', 'kg', v.amount, ${SIZE_VERSION}, '2026-12-01'
      FROM (VALUES
        ('3856025848021', 'CAJ ZELENI 30 G TEA ADORO', '0,300 KG', 0.03),
        ('3856025847925', 'CAJ BRUSNICA 40 G TEA ADORO', '0,400 KG', 0.04),
        ('3856025847765', 'CAJ BOROVNICA 40 G TEA ADORO', '0,400 KG', 0.04),
        ('3856025847789', 'CAJ DIVLJA TRESNJA 40 G TEA ADORO', '0,400 KG', 0.04),
        ('3856025847840', 'CAJ JAGODA I VANILIJA 40 G TEA ADORO', '0,400 KG', 0.04),
        ('other-tea', 'CAJ BRUSNICA 40 G TEA ADORO', '0,400 KG', 0.04)
      ) v(key, title, qty, amount)
      JOIN prices.product p USING (key)
      JOIN prices.chain c ON c.code = 'plodine';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, s.id, 120, '2026-12-01'
      FROM prices.chain_product cp JOIN prices.store s ON s.chain_id = cp.chain_id WHERE s.code = 'tea'`);
    await groupPrices(pool);
    await refreshSearch(pool);
    const tea = await pool.query(`
      SELECT key, min_cents, min_unit_cents FROM prices.search_product
      WHERE key LIKE '385602584%' OR key = 'other-tea' ORDER BY key`);
    expect(tea.rows).toEqual([
      { key: "3856025847765", min_cents: 120, min_unit_cents: 3000 },
      { key: "3856025847789", min_cents: 120, min_unit_cents: 3000 },
      { key: "3856025847840", min_cents: 120, min_unit_cents: 3000 },
      { key: "3856025847925", min_cents: 120, min_unit_cents: 3000 },
      { key: "3856025848021", min_cents: 120, min_unit_cents: 4000 },
      { key: "other-tea", min_cents: 120, min_unit_cents: null },
    ]);
    await pool.query(
      "UPDATE prices.chain_product SET quantity = '0,200 KG' WHERE code = '3856025847925'",
    );
    await refreshSearch(pool);
    const changed = await pool.query(
      "SELECT min_cents, min_unit_cents FROM prices.search_product WHERE key = '3856025847925'",
    );
    expect(changed.rows).toEqual([{ min_cents: 120, min_unit_cents: null }]);
  });

  it("uses approved names only while the original name and brand still match", async () => {
    await pool.query(`
      INSERT INTO prices.chain (code, first_seen) VALUES ('names', '2026-12-01');
      INSERT INTO prices.store (chain_id, code, first_seen)
      SELECT id, 'S1', '2026-12-01' FROM prices.chain WHERE code = 'names';
      INSERT INTO prices.product (key) VALUES ('N1'), ('N2'), ('N3');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT c.id, p.key, p.id, 'Sir bez laktoze ' || p.key, '2026-12-01'
      FROM prices.product p CROSS JOIN prices.chain c WHERE c.code = 'names' AND p.key IN ('N1', 'N2', 'N3');
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, s.id, 100, '2026-12-01'
      FROM prices.chain_product cp JOIN prices.store s ON s.chain_id = cp.chain_id
      WHERE cp.code IN ('N1', 'N2', 'N3');
      INSERT INTO prices.product (key) VALUES ('FA1'), ('FA2'), ('FA3'), ('FA4');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, brand, first_seen)
      SELECT c.id, p.key, p.id, v.title, CASE WHEN p.key='FA4' THEN 'Iso Sport' ELSE 'AWT-HENKEL CD' END, '2026-12-01'
      FROM prices.product p JOIN (VALUES ('FA1','Pjena FA za kupanje jogurt 3 kom'),
        ('FA2','Pjena Fantazija za kupanje'), ('FA3','Pjena Fa za kupanje'), ('FA4','Iso Sport mirni Vindi')) v(k,title) ON v.k=p.key
      CROSS JOIN prices.chain c WHERE c.code='names';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, s.id, 100, '2026-12-01' FROM prices.chain_product cp
      JOIN prices.store s ON s.chain_id=cp.chain_id WHERE cp.code IN ('FA1','FA2','FA3','FA4');
      INSERT INTO prices.product (key) VALUES ('PAIR1'), ('SPLIT1'), ('WEAR1');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT c.id, v.code, p.id, v.title, '2026-12-01'
      FROM prices.product p CROSS JOIN prices.chain c
      JOIN (VALUES ('PAIR1','PAIR1','Čarape Basic crne'), ('PAIR1','PAIR2','Carape 2-para'),
                   ('SPLIT1','SPLIT1','Basic crne'), ('SPLIT1','SPLIT2','Čarape Basic'), ('SPLIT1','SPLIT3','Basic 2P'),
                   ('WEAR1','WEAR1','Hulahopke'), ('WEAR1','WEAR2','Hulahopke V.2/1'))
        v(k,code,title) ON v.k=p.key
      WHERE c.code='names';
      UPDATE prices.chain_product SET size_amount=2, size_unit='kom', sized_version=${SIZE_VERSION},
             quantity='2', unit='kom' WHERE code IN ('PAIR1','SPLIT1');
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, s.id, 100, '2026-12-01' FROM prices.chain_product cp
      JOIN prices.store s ON s.chain_id=cp.chain_id WHERE cp.code IN ('PAIR1','SPLIT1','WEAR1');
      INSERT INTO catalogue.product_name_approval(file_sha256) VALUES (repeat('a',64));
      INSERT INTO catalogue.product_name_batch
        (batch_id, recipe, sample_size, acceptable, wrong, active, file_sha256, sample_keys)
      VALUES ('pilot', 'test', 100, 98, 1, true, repeat('a',64), ARRAY['N1']);
      INSERT INTO catalogue.product_name_candidate
        (batch_id, product_key, original_name, original_brand, name, brand, model, provisional, reason, input_hash, source_hash)
      SELECT 'pilot', i.product_key, v.original_name, v.original_brand, v.name, v.brand, 'test', false, 'test',
             repeat('a',64), i.source_hash
      FROM catalogue.product_name_inputs i
      JOIN (VALUES ('N1', 'Sir bez laktoze N1', NULL, 'Svježi sir Protein N1', 'Mljekara'),
                   ('WEAR1', 'Hulahopke', NULL, 'Hulahopke Liza', NULL),
                   ('SPLIT1', 'Basic crne', NULL, 'Basic crne 2 kom', NULL),
                   ('PAIR1', 'Čarape Basic crne', NULL, 'Čarape Basic crne 2 kom', NULL),
                   ('N2', 'Stari naziv', NULL, 'Drugi sir', NULL),
                   ('N3', 'Sir bez laktoze N3', 'Stara', 'Drugi sir', 'Nova'),
                   ('FA1', 'Pjena FA za kupanje jogurt 3 kom', 'AWT-HENKEL CD', 'Pjena za kupanje jogurt Magic', 'Fa'),
                   ('FA2', 'Pjena Fantazija za kupanje', 'AWT-HENKEL CD', 'Pjena Magic', 'Fa'),
                   ('FA3', 'Pjena Fa za kupanje', 'Old supplier', 'Pjena Magic', 'Fa'),
                   ('FA4', 'Iso Sport mirni Vindi', 'Iso Sport', 'Vindi', 'Vindi'))
        AS v(product_key, original_name, original_brand, name, brand) USING (product_key);
      INSERT INTO catalogue.approved_name_row
      SELECT repeat('a',64), product_key, sha256(convert_to((to_jsonb(c)-'batch_id')::text,'UTF8'))
      FROM catalogue.product_name_candidate c WHERE batch_id='pilot';
      INSERT INTO catalogue.product_name_approval(file_sha256) VALUES (repeat('c',64));
      INSERT INTO catalogue.product_name_batch
        (batch_id, recipe, sample_size, acceptable, wrong, active, file_sha256, sample_keys)
      VALUES ('newer', 'test', 100, 98, 1, true, repeat('c',64), ARRAY['N1']);
      INSERT INTO catalogue.product_name_candidate
      SELECT 'newer', product_key, 'Other store wording', original_brand, 'Other', brand, model,
        provisional, reason, input_hash, source_hash, raw_size
      FROM catalogue.product_name_candidate WHERE batch_id='pilot' AND product_key='N1';
      INSERT INTO catalogue.approved_name_row
      SELECT repeat('c',64), product_key, sha256(convert_to((to_jsonb(c)-'batch_id')::text,'UTF8'))
      FROM catalogue.product_name_candidate c WHERE batch_id='newer'`);
    await groupPrices(pool);
    await refreshSearch(pool);
    expect(
      (
        await pool.query(
          "SELECT name, min_cents, min_unit_cents, size_amount FROM prices.search_product WHERE key IN ('PAIR1','SPLIT1','WEAR1') ORDER BY key",
        )
      ).rows,
    ).toEqual([
      {
        name: "Čarape Basic crne",
        min_cents: 100,
        min_unit_cents: null,
        size_amount: null,
      },
      {
        name: "Basic crne",
        min_cents: 100,
        min_unit_cents: null,
        size_amount: null,
      },
      {
        name: "Hulahopke",
        min_cents: 100,
        min_unit_cents: null,
        size_amount: null,
      },
    ]);

    const brands = await pool.query(`
      SELECT name, brand, name_batch, store_name, store_brand, brand_labelled, min_cents,
             document @@ to_tsquery('simple', 'magic') AS leaked
      FROM prices.search_product WHERE key IN ('FA1','FA2','FA3','FA4') ORDER BY key`);
    expect(brands.rows).toEqual([
      {
        name: "Pjena FA za kupanje jogurt 3 kom",
        brand: "Fa",
        name_batch: "pilot",
        store_name: null,
        store_brand: "AWT-HENKEL CD",
        brand_labelled: true,
        min_cents: 100,
        leaked: false,
      },
      ...["Pjena Fantazija za kupanje", "Pjena Fa za kupanje"].map((name) => ({
        name,
        brand: "AWT-HENKEL CD",
        name_batch: null,
        store_name: null,
        store_brand: null,
        brand_labelled: false,
        min_cents: 100,
        leaked: false,
      })),
      expect.objectContaining({
        name: "Iso Sport mirni Vindi",
        brand: "Iso Sport",
        name_batch: null,
        brand_labelled: false,
      }),
    ]);

    const result = await pool.query(`
      SELECT key, name, brand, name_batch, folded_name, variants, min_cents,
             document @@ to_tsquery('simple', 'laktoze & svjezi & mljekara') AS searchable
      FROM prices.search_product WHERE key IN ('N1', 'N2', 'N3') ORDER BY key`);

    expect(result.rows).toEqual([
      {
        key: "N1",
        name: "Svježi sir Protein N1",
        brand: "Mljekara",
        name_batch: "pilot",
        folded_name: "svjezi sir protein n1",
        variants: ["bez laktoz"],
        min_cents: 100,
        searchable: true,
      },
      expect.objectContaining({
        key: "N2",
        name: "Sir bez laktoze N2",
        brand: null,
        name_batch: null,
      }),
      expect.objectContaining({
        key: "N3",
        name: "Sir bez laktoze N3",
        brand: null,
        name_batch: null,
      }),
    ]);

    const { rows } = await pool.query(
      "SELECT id FROM prices.product WHERE key='N1'",
    );
    const offline = await namesFile(pool, [rows[0].id]);
    expect(new TextDecoder().decode(offline)).toContain(
      "N1\tSir bez laktoze N1",
    );
    await pool.query(
      "UPDATE prices.chain_product SET quantity = '2 kg' WHERE code = 'N1'",
    );
    await refreshSearch(pool);
    const stale = await pool.query(
      "SELECT name, name_batch FROM prices.search_product WHERE key = 'N1'",
    );
    expect(stale.rows).toEqual([
      { name: "Sir bez laktoze N1", name_batch: null },
    ]);

    // Only the supported Fa brand remains eligible after N1's source changed.
    const dir = await mkdtemp(join(tmpdir(), "brand-release-"));
    const file = join(dir, "names.jsonl");
    const client = await pool.connect();
    try {
      const exported = await exportNames(client, file);
      expect(exported.names).toBe(1);
      expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
        name: brands.rows[0].name,
        model: "brand-only:test",
        brand: "Fa",
      });
      const release = await readRelease(file, exported.sha256);
      await client.query(
        "UPDATE catalogue.product_name_batch SET active=false WHERE batch_id='pilot'",
      );
      await refreshSearch(pool);
      expect(await shownNames(client, release)).toBe(0);
      // Here the count is available separately, so the discarded rewrite would pass the detail check.
      await client.query(
        "UPDATE prices.chain_product SET size_amount=3, size_unit='kom', sized_version=$1 WHERE code='FA1'",
        [SIZE_VERSION],
      );
      await publishNames(client, "brand-release", release);
      await refreshSearch(pool);
      expect(await shownNames(client, release)).toBe(1);
      const imported = await client.query(`
        SELECT name, brand, name_batch, store_name, store_brand, brand_labelled, min_cents, size_amount::int AS pieces,
               document @@ to_tsquery('simple', 'magic') AS leaked
        FROM prices.search_product WHERE key='FA1'`);
      expect(imported.rows).toEqual([
        { ...brands.rows[0], name_batch: "brand-release", pieces: 3 },
      ]);
      await client.query(
        "UPDATE prices.chain_product SET name='Pjena za kupanje jogurt Magic' WHERE code='FA1'",
      );
      await refreshSearch(pool);
      expect(await shownNames(client, release)).toBe(0);
      await client.query(
        "UPDATE prices.chain_product SET name=$1 WHERE code='FA1'",
        [brands.rows[0].name],
      );
      await refreshSearch(pool);
      expect(await shownNames(client, release)).toBe(1);
      await unpublishNames(client, "brand-release");
      await refreshSearch(pool);
      expect(await shownNames(client, release)).toBe(0);

      await client.query(`
        INSERT INTO catalogue.published_name
          (load_id, product_key, source_hash, original_name, original_brand, name, brand, model)
        SELECT 'local-title', product_key, source_hash, original_name, original_brand,
               'Fa pjena za kupanje jogurt 3 kom', NULL, 'test'
        FROM catalogue.product_name_candidate WHERE product_key='FA1'`);
      await publishNames(client, "before-label", release);
      await refreshSearch(pool);
      expect(await shownNames(client, release)).toBe(1);
      await client.query(
        "INSERT INTO catalogue.brand_label (brand,label) VALUES ('Fa', NULL)",
      );
      await refreshSearch(pool);
      expect(
        (
          await client.query(
            "SELECT name FROM prices.search_product WHERE key='FA1'",
          )
        ).rows,
      ).toEqual([{ name: "Fa pjena za kupanje jogurt 3 kom" }]);
      const fallback = join(dir, "after-label.jsonl");
      await exportNames(client, fallback);
      expect(
        (await readFile(fallback, "utf8"))
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line)),
      ).toContainEqual(
        expect.objectContaining({
          key: "FA1",
          name: "Fa pjena za kupanje jogurt 3 kom",
          sourceBatch: "local-title",
        }),
      );
      await unpublishNames(client, "before-label");
      await refreshSearch(pool);
      await publishNames(client, "conflict", release);
      await refreshSearch(pool);
      expect(
        (
          await client.query(
            "SELECT name FROM prices.search_product WHERE key='FA1'",
          )
        ).rows,
      ).toEqual([{ name: "Fa pjena za kupanje jogurt 3 kom" }]);
      expect(await shownNames(client, release)).toBe(0);
    } finally {
      client.release();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("keeps a supported brand when a retailer contradicts the proposed claim", async () => {
    await pool.query(`
      INSERT INTO prices.chain (code, first_seen) VALUES ('claim-brand','2026-12-01');
      INSERT INTO prices.store (chain_id, code, first_seen) SELECT id,'1','2026-12-01' FROM prices.chain WHERE code='claim-brand';
      INSERT INTO prices.product (key) VALUES ('juice-brand');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, brand, first_seen)
      SELECT c.id,'juice-brand',p.id,'Sok Vita manje šećera 3 kom','Supplier','2026-12-01'
      FROM prices.product p CROSS JOIN prices.chain c WHERE p.key='juice-brand' AND c.code='claim-brand';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id,s.id,100,'2026-12-01' FROM prices.chain_product cp JOIN prices.store s USING(chain_id)
      WHERE cp.code='juice-brand';
      INSERT INTO catalogue.published_name
        (load_id, product_key, source_hash, original_name, original_brand, name, brand, model)
      SELECT 'juice-load', product_key, source_hash, 'Sok Vita manje šećera 3 kom','Supplier',
             'Sok Vita manje šećera 3 kom Magic bez šećera','Vita','test'
      FROM catalogue.product_name_inputs WHERE product_key='juice-brand'`);
    await groupPrices(pool);
    await refreshSearch(pool);
    expect(
      (
        await pool.query(`
      SELECT name,brand,store_name,document @@ to_tsquery('simple','magic') AS leaked
      FROM prices.search_product WHERE key='juice-brand'`)
      ).rows,
    ).toEqual([
      {
        name: "Sok Vita manje šećera 3 kom",
        brand: "Vita",
        store_name: null,
        leaked: false,
      },
    ]);
  });

  it("rolls back batch activation if the rebuild fails", async () => {
    await pool.query(`
      INSERT INTO catalogue.product_name_approval(file_sha256) VALUES (repeat('b',64));
      INSERT INTO catalogue.product_name_batch
        (batch_id, recipe, sample_size, acceptable, wrong, file_sha256, sample_keys)
      VALUES ('failed', 'test', 100, 98, 1, repeat('b', 64), ARRAY['N1'])`);
    const before = await rows();
    const client = await pool.connect();

    try {
      await expect(
        rebuildSearch(client, async () => {
          await client.query(
            "UPDATE catalogue.product_name_batch SET active = true WHERE batch_id = 'failed'",
          );
          throw new Error("forced failure");
        }),
      ).rejects.toThrow("forced failure");
    } finally {
      client.release();
    }

    const batch = await pool.query(
      "SELECT active FROM catalogue.product_name_batch WHERE batch_id = 'failed'",
    );
    expect(batch.rows).toEqual([{ active: false }]);
    expect(await rows()).toEqual(before);
  });

  it("keeps the last search while the price groups miss the newest import", async () => {
    const before = await rows();

    await pool.query(`
      UPDATE prices.price_group_state SET version = 'older';
      DELETE FROM prices.price_group`);

    try {
      await refreshSearch(pool);

      expect(before).not.toEqual([]);
      expect(await rows()).toEqual(before);
    } finally {
      await pool.query(`
        UPDATE prices.price_group_state SET version = (
          SELECT to_char(data_date, 'YYYY-MM-DD') || '|' || to_char(updated AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
          FROM prices.archive_version ORDER BY data_date DESC, updated DESC LIMIT 1)`);
      await groupPrices(pool);
    }
  });

  it("prepares a chain's prices over its linked codes, weighted by stores and named by the current one", async () => {
    await pool.query(`
      INSERT INTO prices.product (key) VALUES ('M1'), ('M2');
      INSERT INTO catalogue.product_link (member_key, product_key, method, from_day)
      VALUES ('M2', 'M1', 'owner', '2026-12-12');
      INSERT INTO prices.store (chain_id, code, first_seen)
      SELECT id, label, '2026-12-01' FROM prices.chain CROSS JOIN (VALUES ('A9'), ('A10')) AS extra(label) WHERE code = 'alpha';
      INSERT INTO prices.chain_product
        (chain_id, code, product_id, barcode, name, brand, category, unit, quantity, first_seen, replaced_on)
      SELECT c.id, v.code, p.id, p.key, v.name, v.brand, NULL, 'kom', '1 l', '2026-12-01', v.replaced_on::date
      FROM (VALUES ('OLD', 'M1', 'Sok stari', 'STARI', '2026-12-01'), ('NEW', 'M2', 'Sok novi', 'NOVI', NULL))
        AS v(code, key, name, brand, replaced_on)
      JOIN prices.product p ON p.key = v.key CROSS JOIN prices.chain c WHERE c.code = 'alpha';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, special_cents, available, changed_on)
      SELECT cp.id, s.id, v.price, v.special, v.available, '2026-12-01'
      FROM (VALUES ('OLD', 1, 300, 100, NULL), ('NEW', 1, 200, 0, true), ('NEW', 2, 201, NULL, true),
                   ('OLD', 2, 5, NULL, false), ('OLD', 3, 201, NULL, true)) AS v(code, store, price, special, available)
      JOIN prices.chain_product cp ON cp.code = v.code
      JOIN (SELECT id, chain_id, row_number() OVER (PARTITION BY chain_id ORDER BY id) AS n FROM prices.store) s
        ON s.chain_id = cp.chain_id AND s.n = v.store`);
    await pool.query(
      "UPDATE prices.chain_product SET size_amount=1, size_unit='l', sized_version=$1 WHERE code='NEW'",
      [SIZE_VERSION],
    );
    await groupPrices(pool);
    await refreshSearch(pool);

    const basis = await pool.query(
      "SELECT size_amount, min_unit_cents FROM prices.search_product WHERE key='M1'",
    );
    expect(basis.rows).toEqual([{ size_amount: null, min_unit_cents: null }]);
    const result = await pool.query<{ chains: unknown; stores: number }>(
      "SELECT chains, stores FROM prices.search_hit JOIN prices.search_product USING (key) WHERE key = 'M1'",
    );

    // The two exclusive stores sell at 201. The shared store sells at 100 and 200.
    expect(result.rows[0]?.stores).toBe(3);
    expect(result.rows[0]?.chains).toEqual([
      {
        chain: "alpha",
        code: "NEW",
        name: "Sok novi",
        brand: "NOVI",
        unit: "kom",
        quantity: "1 l",
        price_date: "2026-12-01",
        min_cents: 100,
        max_cents: 201,
        avg_cents: 167,
      },
    ]);
  });

  it("weighs a chain's average by how many stores charge each price", async () => {
    await pool.query(`
      INSERT INTO prices.store (chain_id, code, first_seen)
      SELECT c.id, 'W' || n, '2026-12-01' FROM prices.chain c, generate_series(1, 3) n WHERE c.code = 'alpha';
      INSERT INTO prices.product (key) VALUES ('W1');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, first_seen)
      SELECT c.id, 'W1', p.id, 'Voda', '2026-12-01'
      FROM prices.chain c, prices.product p WHERE c.code = 'alpha' AND p.key = 'W1';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, s.id, CASE s.code WHEN 'W3' THEN 400 ELSE 100 END, '2026-12-01'
      FROM prices.chain_product cp JOIN prices.store s USING (chain_id) WHERE cp.code = 'W1' AND s.code LIKE 'W_'`);
    await groupPrices(pool);
    await refreshSearch(pool);

    const hit = await pool.query<{ stores: number; chains: unknown }>(
      "SELECT p.stores, h.chains FROM prices.search_hit h JOIN prices.search_product p USING (key) WHERE key = 'W1'",
    );

    expect(hit.rows).toEqual([
      {
        stores: 3,
        chains: [expect.objectContaining({ avg_cents: 200, min_cents: 100 })],
      },
    ]);
  });

  it("lists a local model's guess on its category page only when at least 70% sure", async () => {
    async function sureAt(probability: number) {
      await pool.query(
        `UPDATE catalogue.product_label SET source = 'local', probability = $1 WHERE product_key = '3850000000001'`,
        [probability],
      );
      await refreshSearch(pool);

      const result = await pool.query<{ type_sure: boolean }>(
        "SELECT type_sure FROM prices.search_product WHERE key = '3850000000001'",
      );

      return result.rows[0]?.type_sure;
    }

    expect(await sureAt(0.69)).toBe(false);
    expect(await sureAt(0.7)).toBe(true);
  });
  it("only shares a unit price across comparable offers, including linked codes", async () => {
    async function offer(
      amount: number | null,
      unit: string | null,
      quantity: string | null,
    ) {
      await pool.query(
        `UPDATE prices.chain_product cp SET size_amount = $1, size_unit = $2, unit = $2, quantity = $3
         FROM prices.product p WHERE p.id = cp.product_id AND p.key = 'alpha:P2'`,
        [amount, unit, quantity],
      );
      await refreshSearch(pool);
      const result = await pool.query(
        `SELECT size_amount::float8 AS amount, size_unit AS unit, min_cents, min_unit_cents
         FROM prices.search_product WHERE key = '3850000000001'`,
      );
      return result.rows[0];
    }

    await pool.query(`
      UPDATE prices.chain_product cp SET size_amount = 25, size_unit = 'kg', unit = 'kg', quantity = '25'
      FROM prices.product p WHERE p.id = cp.product_id AND p.key = '3850000000001'`);
    const hidden = {
      amount: null,
      unit: null,
      min_cents: 99,
      min_unit_cents: null,
    };
    expect(await offer(1, "kg", "1")).toEqual(hidden);
    expect(await offer(25, "kom", "25")).toEqual(hidden);
    expect(await offer(null, null, null)).toEqual(hidden);
    for (const unit of ["kom", "m"]) {
      await pool.query(
        "UPDATE prices.chain_product SET size_unit=$1, unit=$1 WHERE code='P1'",
        [unit],
      );
      expect(await offer(25, unit, "10")).toEqual(hidden);
      expect((await offer(25, unit, "25")).amount).toBe(25);
    }
    await pool.query(
      "UPDATE prices.chain_product SET size_unit='kg', unit='kg' WHERE code='P1'",
    );
    await pool.query(
      "UPDATE prices.chain_product SET size_amount=0.4,quantity='0.4' WHERE code='P1'",
    );
    await pool.query(
      "UPDATE prices.chain_product SET name='KRUH BESKV. 0,40 g S A SJEMENKAMA',size_source='unit_price',unit_price_size=0.399814 WHERE code='P2'",
    );
    expect((await offer(0.4, "kg", null)).amount).toBe(0.4);
    await pool.query(
      "UPDATE prices.chain_product SET size_amount=21,size_unit='kom',unit='kom',quantity='21' WHERE code='P1'",
    );
    await pool.query(
      "UPDATE prices.chain_product SET name='DET. PERWOLL CAPS COLOR 21WL 0,28 kg',size_source='quantity',unit_price_size=21 WHERE code='P2'",
    );
    expect((await offer(21, "kom", "21 kom")).amount).toBe(21);
    await pool.query(
      "UPDATE prices.chain_product SET size_amount=25,size_unit='kg',unit='kg',quantity='25' WHERE code='P1'",
    );
    await pool.query(
      "UPDATE prices.chain_product SET name='Mlijeko',unit_price_size=NULL WHERE code='P2'",
    );
    // Bakmaz lists a 25 kg bag but quotes one kilogram.
    for (const quote of [
      "1",
      "1,000 kg",
      "1000 g",
      "1000 GR",
      "2 kg",
      "500 g",
      "25 l",
    ]) {
      expect(await offer(25, "kg", quote)).toEqual(hidden);
    }
    expect(await offer(25, "kg", "25000 g")).toEqual({
      amount: 25,
      unit: "kg",
      min_cents: 99,
      min_unit_cents: 4,
    });
    await pool.query(
      "UPDATE prices.chain_product SET name='Sugar 500 g', size_source='unit_price' WHERE code='P2'",
    );
    expect(await offer(25, "kg", null)).toEqual(hidden);
    await pool.query(
      "UPDATE prices.chain_product SET name='Mlijeko', sized_version=NULL WHERE code='P2'",
    );
    expect(await offer(25, "kg", "25")).toEqual(hidden);
  });

  it("keeps a product's prepared text until its names change", async () => {
    async function document() {
      await refreshSearch(pool);

      const result = await pool.query<{ document: string }>(
        "SELECT document::text FROM prices.search_product WHERE key = '3850000000001'",
      );

      return result.rows[0]?.document;
    }

    await refreshSearch(pool);
    await pool.query(
      "UPDATE prices.search_product SET document = 'kept' WHERE key = '3850000000001'",
    );

    expect(await document()).toBe("'kept'");

    await pool.query(`
      UPDATE prices.chain_product cp SET name = 'Mlijeko trajno'
      FROM prices.product p WHERE p.id = cp.product_id AND p.key = '3850000000001'`);

    expect(await document()).toContain("'trajno'");

    // A brand alone leaves the shown name as it was, and searches find it all the same.
    await pool.query(`
      UPDATE prices.chain_product cp SET brand = 'Dukat'
      FROM prices.product p WHERE p.id = cp.product_id AND p.key = '3850000000001'`);

    expect(await document()).toContain("'dukat'");
  });

  it("shows a brand's label, and a company's only where the title names it", async () => {
    await pool.query(`
      INSERT INTO prices.chain (code, first_seen) VALUES ('labels', '2026-12-01');
      INSERT INTO prices.store (chain_id, code, first_seen)
      SELECT id, 'S1', '2026-12-01' FROM prices.chain WHERE code = 'labels';
      INSERT INTO prices.product (key) VALUES ('B1'), ('B2'), ('B3'), ('B4'), ('B5'), ('B6'), ('lidl:123'), ('8594000235132');
      INSERT INTO prices.chain_product (chain_id, code, product_id, name, brand, first_seen)
      SELECT c.id, p.key, p.id, v.name, v.brand, '2026-12-01'
      FROM (VALUES ('B1', 'ČARAPE CRNE', 'ČARAPE'), ('B2', 'KOBASICA GAVRILOVIC 1kg', 'GAVRILOVIĆ D.O.O.'),
                   ('B3', 'PAŠTETA 100 g', 'GAVRILOVIĆ D.O.O.'), ('B4', 'JOGURT', 'Dukat'), ('B5', 'LONAC', 'PPK'),
                   ('8594000235132', 'Tereos bijeli kristal šećer, 25 kg', 'PODRAVKA D.D.'), ('B6', 'MARAMICE', 'P&G'), ('lidl:123', NULL, 'LIDL D.O.O.')) AS v(key, name, brand)
      JOIN prices.product p USING (key) CROSS JOIN prices.chain c WHERE c.code = 'labels';
      INSERT INTO prices.current_price (chain_product_id, store_id, price_cents, changed_on)
      SELECT cp.id, s.id, 100, '2026-12-01'
      FROM prices.chain_product cp JOIN prices.store s ON s.chain_id = cp.chain_id
      WHERE cp.code IN ('8594000235132','B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'lidl:123');
      INSERT INTO catalogue.brand_label (brand, label, only_in_title)
      VALUES ('ČARAPE', NULL, false), ('PPK', 'Petrokov', false), ('GAVRILOVIĆ D.O.O.', 'Gavrilović', true),
             ('P&G', 'Procter Gamble', true), ('LIDL D.O.O.', 'Lidl', true)`);
    await groupPrices(pool);
    // The rebuild has to read the price groups alone.
    await pool.query("DELETE FROM prices.current_price");
    await refreshSearch(pool);

    expect(
      (
        await pool.query(
          "SELECT brand, store_brand, brand_labelled FROM prices.search_product WHERE key='8594000235132'",
        )
      ).rows,
    ).toEqual([
      { brand: "Tereos", store_brand: "PODRAVKA D.D.", brand_labelled: true },
    ]);
    const { rows } = await pool.query(`
      SELECT key, brand, store_brand, brand_labelled, document @@ to_tsquery('simple', 'gavrilovic | petrokov | gamble') AS searchable
      FROM prices.search_product WHERE key IN ('B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'lidl:123') ORDER BY key`);

    expect(rows).toEqual([
      {
        key: "B1",
        brand: null,
        store_brand: "ČARAPE",
        brand_labelled: true,
        searchable: false,
      },
      {
        key: "B2",
        brand: "Gavrilović",
        store_brand: "GAVRILOVIĆ D.O.O.",
        brand_labelled: true,
        searchable: true,
      },
      {
        key: "B3",
        brand: null,
        store_brand: "GAVRILOVIĆ D.O.O.",
        brand_labelled: true,
        searchable: true,
      },
      {
        key: "B4",
        brand: "Dukat",
        store_brand: null,
        brand_labelled: false,
        searchable: false,
      },
      {
        key: "B5",
        brand: "Petrokov",
        store_brand: "PPK",
        brand_labelled: true,
        searchable: true,
      },
      {
        key: "B6",
        brand: null,
        store_brand: "P&G",
        brand_labelled: true,
        searchable: false,
      },
      {
        key: "lidl:123",
        brand: null,
        store_brand: "LIDL D.O.O.",
        brand_labelled: true,
        searchable: false,
      },
    ]);

    const products = await pool.query<{ id: number }>(
      "SELECT id FROM prices.product WHERE key IN ('B1', 'B2') ORDER BY key",
    );
    const offline = new TextDecoder().decode(
      await namesFile(
        pool,
        products.rows.map(({ id }) => id),
      ),
    );

    expect(offline).toContain("\tB1\tČARAPE CRNE\n");
    expect(offline).toContain("B2\tKOBASICA GAVRILOVIC 1kg\tGavrilović");
  });

  it("keeps the previous search results after a failed switch and restores them on rollback", async () => {
    const client = await pool.connect();
    try {
      const key = "3850000000001";
      const file = join(workDir, "release.jsonl");
      await client.query(
        "INSERT INTO catalogue.product_label(product_key,taxonomy_version,type_id,source,model,labelled_on) VALUES ($1,'2','large-appliances','pair','test','2026-12-11')",
        [key],
      );
      await publishCatalogue(client, PREVIOUS_TAXONOMY);
      const previous = await rows();
      expect(previous[0]).toContain("large-appliances");
      await expect(
        runOnce(
          runDeps({
            pool,
            workDir,
            today: "2026-12-01",
            archives: [],
            zip: await fixtureArchive("day1"),
            store: createMemoryStore(),
          }),
        ),
      ).rejects.toThrow("Publish the matching catalogue");
      // The name jobs rebuild search on their own, outside the import's check.
      await expect(rebuildSearch(client)).rejects.toThrow(
        "Publish the matching catalogue",
      );
      expect(await rows()).toEqual(previous);
      await client.query(
        "DELETE FROM catalogue.product_label WHERE taxonomy_version='3'",
      );
      const label = {
        key,
        type: "fridges-freezers",
        taxonomyVersion: "3",
        source: "pair",
        model: "test",
        probability: 0.99,
        level: null,
        labelledOn: "2026-12-16",
      };
      await writeFile(file, JSON.stringify({ ...label, key: "absent" }));
      await expect(publishCatalogue(client, TAXONOMY, file)).rejects.toThrow(
        "lack replacement",
      );
      expect(await rows()).toEqual(previous);
      const searched = await pool.query<{ key: string }>(
        "SELECT key FROM prices.search_product",
      );
      await writeFile(
        file,
        searched.rows
          .map((row) => JSON.stringify({ ...label, key: row.key }))
          .join("\n"),
      );
      await publishCatalogue(client, TAXONOMY, file);
      expect((await rows())[0]).toContain("fridges-freezers");
      await client.query(
        "DELETE FROM catalogue.product_label WHERE taxonomy_version='3'",
      );
      await writeFile(file, JSON.stringify({ ...label, key: "absent" }));
      await expect(
        publishCatalogue(client, TAXONOMY, file),
      ).resolves.toMatchObject({ staged: { written: 1 } });
      await publishCatalogue(client, PREVIOUS_TAXONOMY);
      expect(await rows()).toEqual(previous);
    } finally {
      client.release();
    }
  });
});

it.each([
  [
    "FIRE MAX ŠIBICE 55 mm 3 x 100 KOMADA",
    "Šibice 55 mm 3 x 100 komada",
    null,
    true,
  ],
  [
    "FIRE MAX ŠIBICE 42 mm 10 x 40 KOMADA",
    "Šibice 42 mm 10 x 40 komada",
    null,
    true,
  ],
  [
    "FIRE MAX ŠIBICE 55 mm 3 x 100 KOMADA",
    "Šibice 55 mm",
    ["kom", "300"],
    false,
  ],
  ["Svjetiljka BH-16-22280", "Svjetiljka", null, false],
  ["Svjetiljka BH-16-22280", "Svjetiljka BH-16-22281", null, false],
  ["Svjetiljka BH-16-22280", "Svjetiljka BH-16-22280", null, true],
  ["Čarape 14662-6554", "Čarape", null, false],
  ["Čarape F2118-497", "Čarape F2118-497", null, true],
  ["Stalak 25,5x18x20cm", "Stalak", null, false],
  ["Valjak 4*4,5cm", "Valjak, 4x4.5 cm", null, true],
  ["Valjak 4*4,5cm", "Valjak, 4x5 cm", null, false],
  ["Flomaster PEN68", "Flomaster Pen 68", null, true],
  ["Spojnica ART-015", "Spojnica art. 015", null, true],
  ["Flomaster PEN68", "Flomaster Pen 86", null, false],
  ["Flomaster PEN68", "Flomaster 68", null, false],
  ["Vodilica G20", "Vodilica G200", null, false],
  ["Šampon 400ml", "Šampon", null, false],
  ["Šampon 400ml", "Šampon", ["l", "0.4"], true],
  ["Sok 0,2 L", "Sok 200 ml", null, true],
  ["Brašno 1000 g", "Brašno 1 kg", null, true],
  ["Sok 2 dl", "Sok 2 l", null, false],
  ["Keksi 3x100g", "Keksi 3x100 g", null, true],
  ["Ulje 1 LT", "Ulje", null, false],
  ["Ulje PET0,5L", "Ulje PET", null, false],
  ["Sok JAB.1L", "Sok jabuka", null, false],
  ["Keksi 100gx3", "Keksi", null, false],
  ["Brašno 1.000 g", "Brašno 1 kg", null, true],
  ["Kava 1.000gx3", "Kava 1.000 g", null, true],
  ["Kava 1.000gx3", "Kava 1.000 g x 3", null, true],
  ["Sok 200ml", "Sok 200\u00a0ml", null, true],
  ["Sok 200\u00a0ml", "Sok", null, false],
  ["Svjetiljka IP65 GXPS091", "Svjetiljka IP65, GXPS091", null, true],
  ["Spojnica ART-015", "Spojnica ART-015-999", null, false],
  ["Spojnica ART015", "Spojnica ART 015-999", null, false],
  ["Valjak 4*4,5cm", "Valjak, 3x4.5 cm", null, false],
  ["Losion SPF50", "Losion SPF 50+", null, false],
  ["Losion SPF50+", "Losion SPF 50+", null, true],
  ["Losion SPF50+", "Losion SPF 50", null, false],
  ["Losion SPF50", "Losion SPF 50 +", null, false],
  ["Losion SPF50 +", "Losion SPF 50", null, false],
  ["Kamera X5 2x5 m", "Kamera 2x5 m", null, false],
  ["Stalak 25,5x18x20cm", "Stalak 25.5 × 18 × 20 cm", null, true],
  ["Čarape 35/38/P 5 kom", "Čarape 35/38/P 5 kom", ["kom", "5"], true],
  ["Marker 5komad", "Marker", ["kom", "5"], true],
  ["Marker 5komad", "Marker", ["kom", "1"], false],
  ["Carape 2-para", "Carape", ["kom", "2"], false],
  ["Carape 2.par", "Carape 2 par", null, true],
  ["Hulahopke V. 2/1 2P", "Hulahopke V. 2/1 2P", null, true],
  ["Hulahopke V. 2/1 2P", "Hulahopke 2P", null, false],
  ["Marker 5 kom", "Marker", null, false],
  ["Gel za tuš T-400 SK6", "Gel za tuš T-400", null, false],
  ["Produžni kabel 5 m", "Produžni kabel", null, false],
  ["Produžni kabel 10m", "Produžni kabel", null, false],
  ["Produžni kabel 1,5 m", "Produžni kabel", null, false],
  ["Produžni kabel 1,5 m", "Produžni kabel 1.5m", null, true],
  ["Kliješta za led 15 cm", "Kliješta za led", null, false],
  ["Čarape 2 para", "Čarape 2 para 2 komad", null, false],
  ["Čarape 2 para", "Čarape 2 para 2/1", null, false],
  ["Čarape 2 para", "Čarape 2 para 3 para", null, false],
  ["Liza 2 DEN", "Hulahopke Liza 2P DEN", null, false],
  ["Bodi V.62/68", "Bodi 62/68", null, true],
  ["Bodi V.62/68", "Bodi 62/80", null, false],
  ["Hulahopke V.2/1 2P", "Hulahopke 2P", null, false],
  ["Hulahopke V.2/1 2P", "Hulahopke V.1/2 2P", null, false],
  ["Hulahopke V.2/1", "Hulahopke", ["kom", "2"], false],
  ["Hulahopke V.2/1 2P", "Hulahopke V.2/1 2P", null, true],
  ["Hulahopke Liza 2P", "Hulahopke Liza", null, false],
  ["Nazuvice High Cut 2P", "Nazuvice High Cut", null, false],
  ["Socke Quarter 3P", "Socke Quarter", null, false],
  ["Čarape 2P", "Čarape", ["kom", "2"], false],
  ["Čarape 2P", "Čarape 2P", null, true],
  ["Čarape 5 parova", "Čarape 5 kom", null, false],
  ["Čarape 2 para", "Čarape 2 para 2 kom", null, false],
  ["Elfa 2P", "Elfa", ["kom", "2"], true],
  ["Juha 3PAK", "Juha", null, false],
  ["Igra memorije Red Point", "Igra memorije Powerpoint", null, false],
  ["Marker 5 kom", "Marker 15 kom", ["kom", "5"], false],
  ["Stalak 25x18x20 cm", "Stalak 125x18x20 cm", null, false],
  ["Vrećica SDX16-492G NG 16X8X21", "Vrećica 16x8x21", null, false],
  ["Vrećica SDX16-492G NG 16X8X21", "Vrećica SDX16-492G", null, false],
  ["Desert 2x125g", "Desert 250 g", ["kg", "0.25"], false],
  ["Marker 5 kom", "Marker", ["kom", "5.000000"], true],
  ["Marker 5 kom", "Marker", ["kom", "1"], false],
  ["Igra memorije Red Point", "Igra memorije", null, false],
  ["Igra memorije Red Point", "Igra memorije Red Point", null, true],
])(
  "checks retained facts in %s against %s",
  async (original, title, size, expected) => {
    const result = await pool.query(
      `SELECT ${keepsDetails("$1::text", "$2::text", "NULL::text", "($3::text[])")} AS kept`,
      [original, title, size],
    );
    expect(result.rows[0].kept).toBe(expected);
  },
);

it.each([
  [
    "HIPP BABYSANFT VLA. MARA 2U1 ČIŠĆE.& 5X48 K.",
    "HIPP",
    "HiPP",
    "Vlažne maramice Babysanft 2u1",
    5,
    "240 kom",
  ],
  [
    "WATER WIPES VLAŽNE MARAMICE 3 x 48 KOMADA",
    "WATER",
    "WaterWipes",
    "Vlažne maramice",
    3,
    "144 kom",
  ],
] as const)(
  "keeps the nightly wipes title in search for %s",
  async (original, retailer, brand, name, packs, size) => {
    const saved = checkAnswer(
      [
        {
          chain: "mueller",
          name: original,
          brand: retailer,
          unit: "kom",
          quantity: null,
        },
      ],
      { brand, name, packs, size, sure: 3 },
      "",
    );
    if (saved.held !== null) throw new Error(saved.held);
    const result = await pool.query(
      `SELECT ${keepsDetails("$1::text", "$2::text", "$3::text", "(NULL::text[])")} AS kept`,
      [original, saved.name, saved.brand],
    );
    expect(result.rows[0].kept).toBe(true);
  },
);
