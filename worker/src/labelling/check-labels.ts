import type pg from "pg";

import { writeLabels, type Label } from "../catalogue/labels.js";
import { TAXONOMY } from "../catalogue/taxonomy.js";
import { log } from "../log.js";

import {
  decide as askDecision1,
  DecisionRefused,
  DecisionsStopped,
  type IDecision,
} from "./decision1.js";
import { NIGHTLY_MODEL, PAIR_MODEL, UNCONFIRMED_MODEL } from "./label-new.js";
import {
  currentGuesses,
  loadTypeModel,
  type IGuess,
  type ITypeModel,
} from "./model.js";
import {
  MOST_CHAINS_FIRST,
  productRows,
  type IKeyedRow,
} from "./product-rows.js";

// Decision 1 agreeing with our first guess at 0.8 or more was right on 98.3% to 99.1% of checked products (#844).
const PAIR_CONFIDENCE = 0.8;

const CANDIDATES = 15;

// About 857 tokens a question against the free tier's 50,000 a minute, so one question every 1.2 seconds at most.
const PACE_MS = 1_200;

// Half the 30-minute cron, so the next run is rarely skipped behind the lock.
const BUDGET_MS = 15 * 60_000;
const MAX_QUESTIONS = Math.floor(BUDGET_MS / PACE_MS);

// Network or server trouble for this many products in a row ends the run's checks.
const FAILURES_IN_A_ROW = 5;

const REFUSALS_IN_A_ROW = 3;

const WRITE_BATCH = 50;

export interface IChecking {
  geminiKey: string;
  loadModel?: () => ITypeModel;
  decide?: typeof askDecision1;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

interface IUnchecked extends IKeyedRow {
  labelledOn: string;
}

function unchecked(pool: pg.Pool) {
  return productRows<IUnchecked>(
    pool,
    `SELECT p.id, ${MOST_CHAINS_FIRST} AS position, min(l.labelled_on)::text AS "labelledOn"
     FROM catalogue.product_label l
     JOIN prices.product p ON p.key = l.product_key
     JOIN prices.chain_product cp ON cp.product_id = p.id AND cp.replaced_on IS NULL
     WHERE l.taxonomy_version = $1 AND l.source = 'local' AND l.model = $2
     GROUP BY p.id
     ORDER BY position
     LIMIT $3`,
    [TAXONOMY.version, NIGHTLY_MODEL, MAX_QUESTIONS],
  );
}

function checked(
  row: IUnchecked,
  guess: IGuess,
  decision: IDecision | null,
): Label {
  const pair =
    decision !== null &&
    decision.type === guess.type &&
    decision.confidence >= PAIR_CONFIDENCE;

  return {
    key: row.key,
    type: guess.type,
    source: pair ? "pair" : "local",
    level: null,
    probability: pair ? decision.confidence : guess.probability,
    model: pair ? PAIR_MODEL : UNCONFIRMED_MODEL,
    labelledOn: row.labelledOn,
  };
}

/**
 * Asks Gemini Decision 1 to check the worker's unchecked guesses, one question at a time for up to 15 minutes. An
 * agreeing answer makes a `pair`; any other answer marks the guess unconfirmed, so it is asked only once.
 */
export async function checkNightlyLabels(pool: pg.Pool, checking: IChecking) {
  const rows = await unchecked(pool);
  const counts = { pair: 0, unconfirmed: 0, left: rows.length };

  if (rows.length === 0) return counts;

  const model = (checking.loadModel ?? loadTypeModel)();
  const decide = checking.decide ?? askDecision1;
  const now = checking.now ?? Date.now;
  const wait =
    checking.wait ??
    ((ms: number) => new Promise((done) => setTimeout(done, ms)));
  const deadline = now() + BUDGET_MS;
  const pending: Label[] = [];
  // Refusals wait for a real answer: a run of them points at the request, not at the products.
  let refused: Label[] = [];
  let failures = 0;
  let lastStart = -Infinity;
  const client = await pool.connect();

  // A failed write ends the checks, losing at most one batch of answers.
  async function keep(...labels: Label[]) {
    pending.push(...labels);

    for (const label of labels) {
      counts[label.source === "pair" ? "pair" : "unconfirmed"]++;
      counts.left--;
    }

    if (pending.length >= WRITE_BATCH)
      await writeLabels(client, pending.splice(0));
  }

  try {
    for (const row of rows) {
      if (
        now() >= deadline ||
        failures >= FAILURES_IN_A_ROW ||
        refused.length >= REFUSALS_IN_A_ROW
      )
        break;

      await wait(Math.max(0, lastStart + PACE_MS - now()));
      lastStart = now();

      let label: Label;

      try {
        const guesses = currentGuesses(model, row, CANDIDATES);
        const decision = await decide(
          checking.geminiKey,
          row,
          guesses.map((guess) => guess.type),
          { wait, timeLeft: () => deadline - now() },
        ).catch((error: unknown) => {
          if (error instanceof DecisionRefused) return null;
          throw error;
        });

        label = checked(row, guesses[0]!, decision);

        if (decision === null) {
          refused.push(label);
          continue;
        }
      } catch (error) {
        if (error instanceof DecisionsStopped) {
          log.warn("Decision 1 stopped for this run", { error: error.message });
          break;
        }

        // The product stays unchecked and comes back next run.
        failures++;
        log.warn("Decision 1 check failed", {
          key: row.key,
          error: String(error),
        });
        continue;
      }

      failures = 0;
      await keep(...refused.splice(0), label);
    }

    if (refused.length >= REFUSALS_IN_A_ROW) {
      log.warn(
        "Decision 1 refused several questions in a row, leaving them unchecked",
        { refused: refused.length },
      );
      refused = [];
    }

    await keep(...refused);
    if (pending.length > 0) await writeLabels(client, pending.splice(0));
  } finally {
    client.release();
  }

  return counts;
}
