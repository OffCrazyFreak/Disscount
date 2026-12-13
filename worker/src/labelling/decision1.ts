import { TAXONOMY } from "../catalogue/taxonomy.js";

import type { IProductRow } from "./text.js";

const URL_DECISIONS =
  "https://generativelanguage.googleapis.com/v1beta/decisions";

export const DECISION_MODEL = "gemini-decision-1";

// The question the #844 labelling run measured (98.3% to 99.1% right when it agrees with our model), word for word.
const INSTRUCTIONS =
  "Koja je vrsta ovog proizvoda iz hrvatske trgovine? Nazivi su često skraćeni (ČOK. = čokolada). " +
  "Smrznuti proizvodi idu u smrznute vrste. Opću (catch-all) vrstu biraj samo kad nijedna određena ne odgovara.";

const ABOUT = new Map(
  TAXONOMY.aisles.flatMap((aisle) =>
    aisle.types.map((type) => [
      type.id,
      `${type.hr} (${type.en}): npr. ${type.termsHr.slice(0, 6).join(", ")}`,
    ]),
  ),
);

// Python's json.dumps spacing (", " and ": "), so Decision 1 reads the same input the labelling run measured.
function pythonJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(pythonJson).join(", ")}]`;

  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).map(
      ([key, item]) => `${JSON.stringify(key)}: ${pythonJson(item)}`,
    );

    return `{${entries.join(", ")}}`;
  }

  return JSON.stringify(value);
}

export interface IDecision {
  type: string;
  confidence: number;
}

/** Why Decision 1 cannot answer for the rest of this run: the daily quota, a billed or blocked project, or a bad key. */
export class DecisionsStopped extends Error {}

const PER_MINUTE_WAITS_MS = [10_000, 20_000, 40_000];

export async function decide(
  key: string,
  row: IProductRow,
  candidates: string[],
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((done) => setTimeout(done, ms)),
): Promise<IDecision> {
  const input = Object.fromEntries(
    Object.entries({
      names: row.names,
      brand: row.brand,
      chain_categories: row.chainCategories,
      chains: row.chains,
    }).filter(([, value]) =>
      Array.isArray(value) ? value.length > 0 : Boolean(value),
    ),
  );
  const body = JSON.stringify({
    model: DECISION_MODEL,
    input: pythonJson(input),
    questions: {
      type: {
        type: "choice",
        instructions: INSTRUCTIONS,
        criteria: Object.fromEntries(
          candidates.map((id) => [id, ABOUT.get(id) ?? id]),
        ),
      },
    },
  });

  for (let attempt = 0; ; attempt++) {
    const response = await fetch(URL_DECISIONS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body,
      signal: AbortSignal.timeout(120_000),
    });

    if (response.ok) {
      const answer = (
        (await response.json()) as {
          answers: { type: { choice: string; confidence: number } };
        }
      ).answers.type;

      return { type: answer.choice, confidence: answer.confidence };
    }

    const text = (await response.text()).slice(0, 300);

    // 429 rate_limit_exceeded is the per-minute limit and passes; quota_exceeded is the day's 10,000, back at 09:00.
    const perMinute =
      response.status === 429 && !text.includes("quota_exceeded");
    const transient = response.status === 500 || response.status === 503;

    if ((perMinute || transient) && attempt < PER_MINUTE_WAITS_MS.length) {
      await wait(PER_MINUTE_WAITS_MS[attempt]!);
      continue;
    }

    // 402 means a billed project: stop at once, so the worker's free key can never cost money.
    throw new DecisionsStopped(
      `Decision 1 answered HTTP ${response.status}: ${text}`,
    );
  }
}
