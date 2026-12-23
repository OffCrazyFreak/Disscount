import type pg from "pg";
import { z } from "zod";

import { LinkGroups, pairKey } from "./link-groups.js";
import olderSwitches from "./older-barcode-switches.json" with { type: "json" };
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

export type Verdict = z.infer<typeof verdictSchema>;

// Switches from before the worker kept a retired code's name, checked once against saved files (issue #873).
const olderSwitchesSchema = z.object({
  groups: z.array(
    z.object({
      fromDay: z.iso.date(),
      note: z.string(),
      pairs: z.array(z.tuple([productKey, productKey])),
    }),
  ),
});

interface ISynced {
  linked: number;
  ended: number;
  blocked: string[];
}

// The reviewed verdicts the worker ships with (price platform plan, step 5 A), one line each so a PR shows every link.
export const VERDICTS: Verdict[] = withOlderSwitches(
  linkFileSchema.parse(linkFile).verdicts,
);

/** The reviewed file wins over the older list, so correcting an older switch takes one verdict and no other edit. */
function withOlderSwitches(reviewed: Verdict[]): Verdict[] {
  const apart = apartPairs(reviewed);
  const linked = new Set(
    reviewed.filter((v) => v.verdict === "same").map((v) => v.member),
  );

  return [
    ...reviewed,
    ...olderVerdicts().filter(
      (v) => !linked.has(v.member) && !apart.has(pairKey(v.member, v.product)),
    ),
  ];
}

function olderVerdicts(): Verdict[] {
  return olderSwitchesSchema
    .parse(olderSwitches)
    .groups.flatMap(({ fromDay, note, pairs }) =>
      pairs.map(([member, product]) => ({
        member,
        product,
        verdict: "same" as const,
        method: "builder" as const,
        score: null,
        fromDay,
        note,
      })),
    );
}

/** Pairs the report must never offer again: every reviewed pair, whichever way it went. */
export function reviewedPairs(verdicts: Verdict[] = VERDICTS): Set<string> {
  return new Set(verdicts.map((v) => pairKey(v.member, v.product)));
}

/** Pairs nothing may join, neither the file nor the barcode rule. */
export function apartPairs(verdicts: Verdict[]): Set<string> {
  return new Set(
    verdicts
      .filter((v) => v.verdict === "apart")
      .map((v) => pairKey(v.member, v.product)),
  );
}

function desiredLinks(verdicts: Verdict[]): Map<string, Verdict> {
  const self = verdicts.find((v) => v.member === v.product);

  if (self) {
    throw new Error(`verdict pairs ${self.member} with itself`);
  }

  const same = verdicts.filter((v) => v.verdict === "same");
  const apart = apartPairs(verdicts);
  const links = new Map<string, Verdict>();

  for (const v of same) {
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
  const synced: ISynced = { linked: 0, ended: 0, blocked: [] };

  await client.query("BEGIN");

  try {
    const groups = await LinkGroups.load(client, apartPairs(verdicts));

    // By group, because the barcode rule may since have moved both keys on to a newer main key.
    for (const v of verdicts.filter((v) => v.verdict === "apart")) {
      if (groups.mainOf(v.member) !== groups.mainOf(v.product)) continue;

      const leaving = groups.isMember(v.member) ? v.member : v.product;

      await groups.end(leaving, "verdict file calls this pair apart");
      synced.ended += 1;
    }

    for (const v of desired.values()) {
      if (groups.mainOf(v.member) === groups.mainOf(v.product)) continue;

      // A member moves alone; a main key takes its members along, since a link may not chain.
      const moving = groups.isMember(v.member)
        ? [v.member]
        : groups.groupOf(v.member);
      const linked = await groups.join(moving, v.product, v);

      if (linked === null) {
        synced.blocked.push(`${v.member} -> ${v.product}`);
      } else {
        synced.linked += linked;
      }
    }

    // Search merges linked keys when it rebuilds, so a changed link must rebuild it even on a run with no new archive.
    if (synced.linked + synced.ended > 0) {
      await client.query(
        "UPDATE prices.search_state SET rebuilt_at = '-infinity'",
      );
    }

    await client.query("COMMIT");

    return synced;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
