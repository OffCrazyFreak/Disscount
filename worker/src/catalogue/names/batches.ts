import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import type pg from "pg";
import { z } from "zod";

const text = z
  .string()
  .min(1)
  .max(1000)
  .regex(/^[^\p{Cc}]+$/u)
  .refine((value) => value.trim() === value);
const candidate = z.strictObject({
  key: text.pipe(z.string().max(100)),
  originalName: text,
  originalBrand: text.nullable(),
  name: text,
  brand: text.nullable(),
  model: text.pipe(z.string().max(150)),
  provisional: z.boolean(),
  reason: text,
  sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
  inputHash: z.string().regex(/^[a-f0-9]{64}$/),
  rawSize: text.pipe(z.string().max(150)).nullable(),
});

const audit = z.strictObject({
  recipe: text,
  fileSha256: z.string().regex(/^[a-f0-9]{64}$/),
  sampleKeys: z.array(text),
  sampleSize: z.int().min(100),
  acceptable: z.int().nonnegative(),
  wrong: z.int().nonnegative(),
  rows: z.int().positive(),
  provisional: z.boolean(),
});

async function insert(
  client: pg.PoolClient,
  id: string,
  rows: z.infer<typeof candidate>[],
) {
  await client.query(
    `INSERT INTO catalogue.product_name_candidate
    (batch_id,product_key,original_name,original_brand,name,brand,model,provisional,reason,input_hash,raw_size,source_hash)
    SELECT $1,key,"originalName","originalBrand",name,brand,model,provisional,reason,"inputHash","rawSize", (SELECT source_hash FROM catalogue.product_name_inputs WHERE product_key=x.key AND source_hash=x."sourceHash")
    FROM jsonb_to_recordset($2::jsonb) AS x(key text,"originalName" text,"originalBrand" text,
      name text,brand text,model text,provisional boolean,reason text,"inputHash" text,"rawSize" text,"sourceHash" text)`,
    [id, JSON.stringify(rows)],
  );
}

export async function stageNames(
  client: pg.PoolClient,
  id: string,
  path: string,
  metadata: unknown,
) {
  const check = audit.parse(metadata);
  if (
    new Set(check.sampleKeys).size !== check.sampleSize ||
    check.sampleKeys.length !== check.sampleSize
  )
    throw new Error("Missing or repeated audit keys");
  const hash = createHash("sha256");
  await client.query("BEGIN");
  try {
    await client.query(
      `INSERT INTO catalogue.product_name_batch(batch_id,recipe,sample_size,acceptable,wrong,file_sha256,sample_keys)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        id,
        check.recipe,
        check.sampleSize,
        check.acceptable,
        check.wrong,
        check.fileSha256,
        check.sampleKeys,
      ],
    );
    let count = 0;
    const rows: z.infer<typeof candidate>[] = [];
    const input = createReadStream(path);
    input.on("data", (chunk) => hash.update(chunk));
    try {
      for await (const line of createInterface({
        input,
        crlfDelay: Infinity,
      })) {
        const row = candidate.parse(JSON.parse(line));
        if (row.provisional !== check.provisional)
          throw new Error("Separate provisional names from checked batches");
        rows.push(row);
        count++;
        if (rows.length === 1000) {
          await insert(client, id, rows);
          rows.length = 0;
        }
      }
    } finally {
      input.destroy();
    }
    if (count !== check.rows)
      throw new Error(`Expected ${check.rows} names, read ${count}`);
    if (hash.digest("hex") !== check.fileSha256)
      throw new Error("File differs from audit");
    if (rows.length) await insert(client, id, rows);
    await client.query("COMMIT");
    return count;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function switchNames(
  client: pg.PoolClient,
  id: string,
  active: boolean,
) {
  const result = await client.query(
    `UPDATE catalogue.product_name_batch SET active=$2,changed_at=clock_timestamp()
     WHERE batch_id=$1 AND active<>$2 AND (NOT $2 OR EXISTS (
       SELECT FROM catalogue.product_name_approval a WHERE a.file_sha256=product_name_batch.file_sha256
       AND a.database_name=current_database()))`,
    [id, active],
  );
  if (!result.rowCount)
    throw new Error(
      "Unknown batch, missing approval or already in requested state",
    );
}
