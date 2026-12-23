import type pg from "pg";

import { LinkGroups } from "./link-groups.js";
import { apartPairs, type Verdict } from "./links.js";

export interface IRuleLink {
  member: string;
  product: string;
  fromDay: string;
  note: string;
}

/**
 * Writes the links a rule found, each key's whole group at once, and returns how many; `apart` verdicts always win.
 * With `keepLinked`, a key that already belongs to a newer barcode stays there instead of bringing that one along.
 */
export async function writeRuleLinks(
  client: pg.PoolClient,
  found: IRuleLink[],
  verdicts: Verdict[],
  { keepLinked = false } = {},
): Promise<number> {
  let linked = 0;

  await client.query("BEGIN");

  try {
    const groups = await LinkGroups.load(client, apartPairs(verdicts));

    for (const { member, product, fromDay, note } of found) {
      if (groups.mainOf(member) === groups.mainOf(product)) continue;
      if (keepLinked && groups.isMember(member)) continue;

      const joined = await groups.join(groups.groupOf(member), product, {
        method: "rule",
        score: null,
        fromDay,
        note,
      });

      linked += joined ?? 0;
    }

    if (linked > 0) {
      await client.query(
        "UPDATE prices.search_state SET rebuilt_at = '-infinity'",
      );
    }

    await client.query("COMMIT");

    return linked;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
