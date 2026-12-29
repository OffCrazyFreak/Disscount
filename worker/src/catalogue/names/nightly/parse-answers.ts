import { z } from "zod";

import { FIRST_ID } from "./prompt.js";

// [id, brand, name, size, packs, sure]
const answer = z.tuple([
  z.coerce.number().int(),
  z.string(),
  z.string(),
  z.string(),
  z.int().positive(),
  z.int().min(1).max(3),
]);

export interface IAnswer {
  brand: string;
  name: string;
  size: string;
  packs: number;
  sure: number;
}

/** One array a line; a cut or malformed line is skipped, and its product is asked again another day. */
export function parseAnswers(text: string) {
  const answers = new Map<number, IAnswer>();
  const repeated = new Set<number>();

  for (const line of text.split("\n")) {
    let row: unknown;

    try {
      row = JSON.parse(line.trim().replace(/,$/, ""));
    } catch {
      continue;
    }

    const parsed = answer.safeParse(row);

    if (!parsed.success) continue;

    const [id, brand, name, size, packs, sure] = parsed.data;

    if (answers.has(id - FIRST_ID)) repeated.add(id - FIRST_ID);
    answers.set(id - FIRST_ID, { brand, name, size, packs, sure });
  }

  // Two answers for one id mean the lines slipped, so neither is trusted.
  for (const index of repeated) answers.delete(index);

  return answers;
}
