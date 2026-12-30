import type pg from "pg";

import { log } from "../../../log.js";

import { checkAnswer } from "./check-answer.js";
import { askGemini, KeyRefused } from "./gemini.js";
import { countRequest, readNight, spendNight } from "./night.js";
import { parseAnswers } from "./parse-answers.js";
import type { IPendingProduct } from "./pending.js";
import { buildPrompt } from "./prompt.js";

// The first is asked; the next only when it fails. The one-time cleanup's measurements decide this list (#920).
const NAME_MODELS = ["gemini-4-helium", "gemini-4-hydrogen"];

const PRODUCTS_PER_REQUEST = 1650;

// Failed requests use the free daily allowance too.
export const MAX_REQUESTS_PER_DAY = 6;

export interface IAnswered {
  product: IPendingProduct;
  model: string;
  verdict: ReturnType<typeof checkAnswer>;
}

export interface INamingOptions {
  geminiKey: string;
  ask?: typeof askGemini;
  signal?: AbortSignal;
}

async function askChunk(
  pool: pg.Pool,
  day: string,
  products: IPendingProduct[],
  { geminiKey, ask = askGemini, signal }: INamingOptions,
): Promise<IAnswered[]> {
  const prompt = buildPrompt(products.map(({ variants }) => variants));

  for (const model of NAME_MODELS) {
    if ((await readNight(pool, day)).requests >= MAX_REQUESTS_PER_DAY) break;

    // Without the naming lock another run may be asking too.
    signal?.throwIfAborted();
    await countRequest(pool, day);

    try {
      const answers = parseAnswers(await ask(geminiKey, model, prompt));
      const answered = [...answers].flatMap(([index, answer]) => {
        const product = products[index];

        return product
          ? [
              {
                product,
                model,
                verdict: checkAnswer(
                  product.variants,
                  answer,
                  product.rule_size,
                ),
              },
            ]
          : [];
      });

      if (answered.length > 0) return answered;

      log.warn("name request brought no usable answer", { model });
    } catch (error) {
      if (error instanceof KeyRefused) {
        await spendNight(pool, day, MAX_REQUESTS_PER_DAY);
        throw error;
      }

      log.warn("name request failed", { model, error: String(error) });
    }
  }

  return [];
}

/** Stops at the first request nothing could answer, so a busy hour does not spend the whole day's share. */
export async function askNames(
  pool: pg.Pool,
  day: string,
  pending: IPendingProduct[],
  options: INamingOptions,
) {
  const answered: IAnswered[] = [];
  let refused: KeyRefused | null = null;

  for (let start = 0; start < pending.length; start += PRODUCTS_PER_REQUEST) {
    try {
      const chunk = await askChunk(
        pool,
        day,
        pending.slice(start, start + PRODUCTS_PER_REQUEST),
        options,
      );

      if (chunk.length === 0) break;

      answered.push(...chunk);
    } catch (error) {
      if (!(error instanceof KeyRefused)) throw error;

      // Handed back, so the answers that did come are still judged before the run fails.
      refused = error;
      break;
    }
  }

  return { answered, refused };
}
