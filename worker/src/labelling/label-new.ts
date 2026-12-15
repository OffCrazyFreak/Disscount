import type pg from "pg";

import { writeLabels, type Label } from "../catalogue/labels.js";
import { TAXONOMY } from "../catalogue/taxonomy.js";

import { DECISION_MODEL } from "./decision1.js";
import {
  currentGuesses,
  loadTypeModel,
  TYPE_MODEL_VERSION,
  type ITypeModel,
} from "./model.js";
import {
  MOST_CHAINS_FIRST,
  productRows,
  type IKeyedRow,
} from "./product-rows.js";

// Owner, 2026-12-13: "5,000 a night", raised to 8,000 on 2026-12-15, so a new chain's 100,000 products drain over days.
const DAILY_CAP = 8_000;

/** The model names of worker labels: our unchecked guess, a guess Decision 1 did not confirm, and a confirmed pair. */
export const NIGHTLY_MODEL = `${TYPE_MODEL_VERSION} nightly`;
export const UNCONFIRMED_MODEL = `${NIGHTLY_MODEL}, ${DECISION_MODEL} unconfirmed`;
export const PAIR_MODEL = `${DECISION_MODEL} ${NIGHTLY_MODEL}`;

// A check keeps the guess's day, so the cap counts each product once whatever its check said.
async function remainingToday(pool: pg.Pool, today: string) {
  const result = await pool.query<{ count: string }>(
    `SELECT count(*) FROM catalogue.product_label
     WHERE taxonomy_version = $1 AND labelled_on = $2 AND model = ANY($3)`,
    [TAXONOMY.version, today, [NIGHTLY_MODEL, UNCONFIRMED_MODEL, PAIR_MODEL]],
  );

  return DAILY_CAP - Number(result.rows[0]!.count);
}

function unlabelled(pool: pg.Pool, limit: number) {
  return productRows<IKeyedRow>(
    pool,
    `SELECT p.id, ${MOST_CHAINS_FIRST} AS position
     FROM prices.product p
     JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
     WHERE NOT EXISTS (SELECT 1 FROM catalogue.product_label l WHERE l.product_key = p.key AND l.taxonomy_version = $1)
     GROUP BY p.id
     ORDER BY position
     LIMIT $2`,
    [TAXONOMY.version, limit],
  );
}

/** Gives products with no type our model's first guess, up to 8,000 a day; the check step may confirm it later. */
export async function labelNewProducts(
  pool: pg.Pool,
  today: string,
  loadModel: () => ITypeModel = loadTypeModel,
) {
  const remaining = await remainingToday(pool, today);
  const rows = remaining > 0 ? await unlabelled(pool, remaining) : [];

  if (rows.length === 0) return 0;

  const model = loadModel();
  const labels = rows.map((row): Label => {
    const guess = currentGuesses(model, row, 1)[0]!;

    return {
      key: row.key,
      type: guess.type,
      source: "local",
      level: null,
      probability: guess.probability,
      model: NIGHTLY_MODEL,
      labelledOn: today,
    };
  });
  const client = await pool.connect();

  try {
    await writeLabels(client, labels);
  } finally {
    client.release();
  }

  return labels.length;
}
