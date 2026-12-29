import { createHash } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { startPricesDatabase } from "../../../test/postgres.js";
import { stageNames, switchNames } from "./batches.js";

it("keeps an audit trail, refuses bad loads and restores the previous choice", async () => {
  const { container, pool } = await startPricesDatabase();
  const client = await pool.connect();
  const dir = await mkdtemp(join(tmpdir(), "name-batch-"));
  const file = join(dir, "names.jsonl");
  const row = {
    key: "123",
    originalName: "MLIJEKO",
    originalBrand: null,
    name: "Mlijeko",
    brand: null,
    model: "test",
    provisional: false,
    reason: "checked",
    sourceHash: createHash("sha256")
      .update(
        createHash("sha256")
          .update('["test", "MLIJEKO", "", "", ""]')
          .digest("hex"),
      )
      .digest("hex"),
    inputHash: "a".repeat(64),
    rawSize: "1 l",
  };
  const audit = {
    recipe: "test",
    rows: 1,
    sampleKeys: Array.from({ length: 100 }, (_, i) => String(i)),
    fileSha256: createHash("sha256").update(JSON.stringify(row)).digest("hex"),
    sampleSize: 100,
    acceptable: 97,
    wrong: 1,
    provisional: false,
  };
  const live = async () =>
    (await client.query("SELECT batch_id FROM catalogue.current_product_name"))
      .rows;
  try {
    await client.query(`INSERT INTO prices.product(key) VALUES ('123');
      INSERT INTO prices.chain(code,first_seen) VALUES ('test',current_date);
      INSERT INTO prices.chain_product(chain_id,product_id,code,name,first_seen) SELECT c.id,p.id,'1','MLIJEKO',current_date FROM prices.chain c CROSS JOIN prices.product p`);
    await writeFile(file, JSON.stringify(row));
    await expect(
      stageNames(client, "bad", file, { ...audit, fileSha256: "b".repeat(64) }),
    ).rejects.toThrow(/differs/);
    await expect(
      stageNames(client, "bad", file, { ...audit, wrong: 3 }),
    ).rejects.toThrow();
    await expect(
      stageNames(client, "bad", file, { ...audit, rows: 2 }),
    ).rejects.toThrow(/Expected/);
    await expect(
      stageNames(client, "bad", file, { ...audit, provisional: true }),
    ).rejects.toThrow(/Separate/);
    await client.query("UPDATE prices.chain_product SET quantity='12'");
    await expect(stageNames(client, "stale", file, audit)).rejects.toThrow(
      /source_hash/,
    );
    await client.query("UPDATE prices.chain_product SET quantity=NULL");
    await stageNames(client, "first", file, audit);
    expect(await live()).toEqual([]);
    await expect(switchNames(client, "first", true)).rejects.toThrow(
      /approval/,
    );
    await expect(
      client.query(
        "UPDATE catalogue.product_name_batch SET active=true WHERE batch_id='first'",
      ),
    ).rejects.toThrow(/approval/);
    const other = createHash("sha256")
      .update(JSON.stringify({ ...row, provisional: true }))
      .digest("hex");
    await client.query(
      "INSERT INTO catalogue.product_name_approval(file_sha256) VALUES ($1),($2)",
      [audit.fileSha256, other],
    );
    await switchNames(client, "first", true);
    await writeFile(file, JSON.stringify({ ...row, provisional: true }));
    await stageNames(client, "second", file, {
      ...audit,
      provisional: true,
      fileSha256: other,
    });
    expect(await live()).toEqual([]);
    await client.query(`INSERT INTO catalogue.approved_name_row
      SELECT b.file_sha256, c.product_key, sha256(convert_to((to_jsonb(c)-'batch_id')::text,'UTF8'))
      FROM catalogue.product_name_candidate c JOIN catalogue.product_name_batch b USING(batch_id)`);
    await client.query("BEGIN");
    await client.query(
      "UPDATE catalogue.product_name_candidate SET name='Other' WHERE batch_id='first'",
    );
    expect(await live()).toEqual([]);
    await client.query("ROLLBACK");
    await switchNames(client, "second", true);
    expect(await live()).toEqual([{ batch_id: "first" }]);
    await client.query("BEGIN");
    await switchNames(client, "first", false);
    expect(await live()).toEqual([{ batch_id: "second" }]);
    await client.query("ROLLBACK");
    expect(await live()).toEqual([{ batch_id: "first" }]);
    await client.query(`INSERT INTO catalogue.published_name
      (load_id, product_key, source_hash, original_name, original_brand, name, model)
      SELECT 'loaded', product_key, source_hash, original_name, original_brand, 'Published', 'test'
      FROM catalogue.product_name_candidate WHERE batch_id='first'`);
    expect(await live()).toEqual([{ batch_id: "first" }]);
    await switchNames(client, "first", false);
    await switchNames(client, "second", false);
    expect(await live()).toEqual([{ batch_id: "loaded" }]);
    await client.query("DELETE FROM catalogue.published_name");
    expect(await live()).toEqual([]);
    expect(
      (
        await client.query(
          "SELECT count(*)::int AS n FROM catalogue.product_name_candidate",
        )
      ).rows,
    ).toEqual([{ n: 2 }]);
  } finally {
    client.release();
    await pool.end();
    await container.stop();
    await rm(dir, { recursive: true, force: true });
  }
}, 120000);
