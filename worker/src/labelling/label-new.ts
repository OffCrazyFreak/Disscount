import type pg from "pg";

import { writeLabels, type Label } from "../catalogue/labels.js";
import { TAXONOMY } from "../catalogue/taxonomy.js";
import { log } from "../log.js";

import { decide as askDecision1, DECISION_MODEL } from "./decision1.js";
import {
  loadTypeModel,
  TYPE_MODEL_VERSION,
  type IGuess,
  type ITypeModel,
} from "./model.js";
import { PRODUCT_ROWS, trimmed, type IKeyedRow } from "./product-rows.js";

// Owner, 2026-12-13: "5,000 a night", so a new chain's 100,000 products drain over days instead of one long run.
const DAILY_CAP = 5_000;

// Decision 1 agreeing with our first guess at 0.8 or more was right on 98.3% to 99.1% of checked products (#844).
const PAIR_CONFIDENCE = 0.8;

const CANDIDATES = 15;
const PARALLEL = 4;
const DECISION_BUDGET_MS = 10 * 60_000;
const WRITE_BATCH = 200;

const PAIR_MODEL = `${DECISION_MODEL} ${TYPE_MODEL_VERSION}`;

export interface ILabelling {
  geminiKey: string | null;
  loadModel?: () => ITypeModel;
  decide?: typeof askDecision1;
  now?: () => number;
}

async function remainingToday(pool: pg.Pool, today: string) {
  const result = await pool.query<{ count: string }>(
    `SELECT count(*) FROM catalogue.product_label
     WHERE taxonomy_version = $1 AND labelled_on = $2 AND model IN ($3, $4)`,
    [TAXONOMY.version, today, TYPE_MODEL_VERSION, PAIR_MODEL],
  );

  return DAILY_CAP - Number(result.rows[0]!.count);
}

// Products sold in more chains first (owner, #844: "the most important are items that multiple stores have").
async function unlabelled(pool: pg.Pool, limit: number) {
  const result = await pool.query<IKeyedRow>(
    `${PRODUCT_ROWS}
     WHERE NOT EXISTS (SELECT 1 FROM catalogue.product_label l WHERE l.product_key = p.key AND l.taxonomy_version = $1)
     GROUP BY p.id
     ORDER BY "chainCount" DESC, newest DESC, p.key
     LIMIT $2`,
    [TAXONOMY.version, limit],
  );

  return result.rows.map(trimmed);
}

function label(
  key: string,
  today: string,
  guess: IGuess,
  decision?: { type: string; confidence: number },
): Label {
  const pair =
    decision !== undefined &&
    decision.type === guess.type &&
    decision.confidence >= PAIR_CONFIDENCE;

  return {
    key,
    type: guess.type,
    source: pair ? "pair" : "local",
    level: null,
    probability: pair ? decision.confidence : guess.probability,
    model: pair ? PAIR_MODEL : TYPE_MODEL_VERSION,
    labelledOn: today,
  };
}

/**
 * Gives products with no type our model's first guess, and asks Gemini Decision 1 to check it when a key is set: an
 * agreeing answer makes it a `pair` label, which search treats as checked. Up to 5,000 products a day.
 */
export async function labelNewProducts(
  pool: pg.Pool,
  today: string,
  labelling: ILabelling,
) {
  const remaining = await remainingToday(pool, today);
  const rows = remaining > 0 ? await unlabelled(pool, remaining) : [];

  if (rows.length === 0) return { local: 0, pair: 0, waiting: 0 };

  const model = (labelling.loadModel ?? loadTypeModel)();
  const decide = labelling.decide ?? askDecision1;
  const now = labelling.now ?? Date.now;
  const deadline = now() + DECISION_BUDGET_MS;
  const pending: Label[] = [];
  const counts = { local: 0, pair: 0, waiting: 0 };
  let asking = labelling.geminiKey !== null;
  let next = 0;
  const client = await pool.connect();
  // One transaction at a time on the client, whichever of the parallel checks fills a batch.
  let writing = Promise.resolve();

  function flush() {
    const batch = pending.splice(0);

    if (batch.length > 0)
      writing = writing.then(
        async () => void (await writeLabels(client, batch)),
      );

    return writing;
  }

  async function keep(result: Label) {
    pending.push(result);
    counts[result.source === "pair" ? "pair" : "local"]++;

    if (pending.length >= WRITE_BATCH) await flush();
  }

  async function work() {
    while (next < rows.length) {
      const row = rows[next++]!;
      const guesses = model.guess(row, CANDIDATES);

      if (asking && now() >= deadline) {
        counts.waiting++;
        continue;
      }

      if (!asking) {
        await keep(label(row.key, today, guesses[0]!));
        continue;
      }

      try {
        const decision = await decide(
          labelling.geminiKey!,
          row,
          guesses.map((guess) => guess.type),
        );
        await keep(label(row.key, today, guesses[0]!, decision));
      } catch (error) {
        // A failed check never costs the label: this product and the rest of the run keep our model's guess.
        if (asking)
          log.warn("Decision 1 stopped for this run", { error: String(error) });
        asking = false;
        await keep(label(row.key, today, guesses[0]!));
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: PARALLEL }, work));
    await flush();
  } finally {
    client.release();
  }

  return counts;
}
