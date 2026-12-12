import type pg from "pg";
import { z } from "zod";

import linkFile from "./product-links.json" with { type: "json" };

const productKey = z.string().min(1).max(50);

// "same" links a member key to a product's main key; "apart" keeps a pair out of the candidate report for good.
const verdictSchema = z.object({
  member: productKey,
  product: productKey,
  verdict: z.enum(["same", "apart"]),
  method: z.enum(["owner", "builder"]),
  score: z.number().min(0).max(1).nullable(),
  fromDay: z.iso.date(),
  note: z.string().nullable(),
});

const linkFileSchema = z.object({ verdicts: z.array(verdictSchema) });

type Verdict = z.infer<typeof verdictSchema>;

interface ISynced {
  linked: number;
  ended: number;
  blocked: string[];
}

// The reviewed verdicts the worker ships with (price platform plan, step 5 A), one line each so a PR shows every link.
export const VERDICTS: Verdict[] = linkFileSchema.parse(linkFile).verdicts;

export function pairKey(a: string, b: string): string {
  return [a, b].sort().join("\t");
}

/** Pairs the report must never offer again: every reviewed pair, whichever way it went. */
export function reviewedPairs(verdicts: Verdict[] = VERDICTS): Set<string> {
  return new Set(verdicts.map((v) => pairKey(v.member, v.product)));
}

function desiredLinks(verdicts: Verdict[]): Map<string, Verdict> {
  const same = verdicts.filter((v) => v.verdict === "same");
  const apart = new Set(
    verdicts
      .filter((v) => v.verdict === "apart")
      .map((v) => pairKey(v.member, v.product)),
  );
  const links = new Map<string, Verdict>();

  for (const v of same) {
    if (v.member === v.product) {
      throw new Error(`verdict links ${v.member} to itself`);
    }

    if (apart.has(pairKey(v.member, v.product))) {
      throw new Error(`${v.member} and ${v.product} are both same and apart`);
    }

    if (links.has(v.member)) {
      throw new Error(`${v.member} has two same verdicts`);
    }

    links.set(v.member, v);
  }

  for (const v of links.values()) {
    if (links.has(v.product)) {
      throw new Error(
        `${v.member} links to ${v.product}, which is itself linked; link to the main key`,
      );
    }
  }

  return links;
}

/** Writes the links the verdict file adds and ends those it calls apart; a link it never named stays. */
export async function syncLinks(
  client: pg.PoolClient,
  verdicts: Verdict[] = VERDICTS,
): Promise<ISynced> {
  const desired = desiredLinks(verdicts);
  const apart = verdicts.filter((v) => v.verdict === "apart");

  await client.query("BEGIN");

  try {
    const current = await client.query<{
      member_key: string;
      product_key: string;
    }>("SELECT member_key, product_key FROM catalogue.current_link");
    const now = new Map(
      current.rows.map((row) => [row.member_key, row.product_key]),
    );
    const ends = apart.flatMap((v) =>
      [v.member, v.product].filter(
        (key) => now.get(key) === (key === v.member ? v.product : v.member),
      ),
    );

    for (const member of ends) {
      now.delete(member);
    }

    const changes = [...desired.values()].filter(
      (v) => now.get(v.member) !== v.product,
    );

    for (const v of changes) {
      now.set(v.member, v.product);
    }

    // A link the database already holds can make a verdict chain; that verdict waits and the rest still go in.
    const mains = new Set(now.values());
    const blocked = changes.filter(
      (v) => now.has(v.product) || mains.has(v.member),
    );
    const links = changes.filter((v) => !blocked.includes(v));

    if (ends.length > 0) {
      await client.query(
        `INSERT INTO catalogue.product_link (member_key, product_key, method, from_day, note)
         SELECT m, m, 'builder', current_date, 'verdict file calls this pair apart' FROM unnest($1::text[]) AS m`,
        [ends],
      );
    }

    for (const v of links) {
      await client.query(
        `INSERT INTO catalogue.product_link (member_key, product_key, method, score, from_day, note)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [v.member, v.product, v.method, v.score, v.fromDay, v.note],
      );
    }

    await client.query("COMMIT");

    return {
      linked: links.length,
      ended: ends.length,
      blocked: blocked.map((v) => `${v.member} -> ${v.product}`),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
