import { TAXONOMY } from "../catalogue/taxonomy.js";

import type { IProductRow } from "./text.js";

const URL_DECISIONS =
  "https://generativelanguage.googleapis.com/v1beta/decisions";

export const DECISION_MODEL = "gemini-decision-1";

// The question the #844 labelling run measured, word for word.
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

// Python's json.dumps spacing, so Decision 1 reads the input the labelling run measured.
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

/** Decision 1 cannot answer anything more in this run: the day's quota, a billed project, or a refused key. */
export class DecisionsStopped extends Error {}

/** Decision 1 refused this one product's question; asking again would get the same answer. */
export class DecisionRefused extends Error {}

// Error codes from ai.google.dev/gemini-api/docs/api-errors: these fail every question, so the run's checks end.
const STOP_CODES = new Set([
  "authentication",
  "payment_required",
  "permission_denied",
  "quota_exceeded",
  "failed_precondition",
  "not_found",
  "model_not_found",
  "parameter_unknown",
]);
const STOP_STATUSES = new Set([401, 402, 403, 404]);
const RETRY_WAITS_MS = [60_000, 60_000];

function requestBody(row: IProductRow, candidates: string[]) {
  // The labelling run sent at most five names.
  const input = Object.fromEntries(
    Object.entries({
      names: row.names.slice(0, 5),
      brand: row.brand,
      chain_categories: row.chainCategories,
      chains: row.chains,
    }).filter(([, value]) =>
      Array.isArray(value) ? value.length > 0 : Boolean(value),
    ),
  );

  return JSON.stringify({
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
}

async function send(key: string, body: string) {
  try {
    return await fetch(URL_DECISIONS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error));
  }
}

async function answerOf(response: Response): Promise<IDecision> {
  const answer = (
    (await response.json()) as {
      answers?: { type?: { choice?: string; confidence?: number } };
    }
  ).answers?.type;

  if (
    typeof answer?.choice !== "string" ||
    typeof answer.confidence !== "number"
  ) {
    throw new DecisionRefused("Decision 1 answered without a choice");
  }

  return { type: answer.choice, confidence: answer.confidence };
}

function errorCode(body: string) {
  try {
    const code = (JSON.parse(body) as { error?: { code?: unknown } }).error
      ?.code;

    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

export async function decide(
  key: string,
  row: IProductRow,
  candidates: string[],
  wait: (ms: number) => Promise<void> = (ms) =>
    new Promise((done) => setTimeout(done, ms)),
): Promise<IDecision> {
  const body = requestBody(row, candidates);

  for (let attempt = 0; ; attempt++) {
    const response = await send(key, body);

    if (!(response instanceof Error) && response.ok) return answerOf(response);

    const status = response instanceof Error ? 0 : response.status;
    const text =
      response instanceof Error
        ? String(response)
        : (await response.text()).slice(0, 300);
    const code = errorCode(text);
    const failure = `Decision 1 answered HTTP ${status} ${code ?? ""}: ${text}`;

    // 402 means a billed project: stop at once, so the worker's free key can never cost money.
    if (STOP_STATUSES.has(status) || (code && STOP_CODES.has(code))) {
      throw new DecisionsStopped(failure);
    }

    if (status === 400) throw new DecisionRefused(failure);

    // The per-minute limit, a server error or the network: the next minute usually passes.
    if (attempt >= RETRY_WAITS_MS.length) throw new Error(failure);

    await wait(RETRY_WAITS_MS[attempt]!);
  }
}
