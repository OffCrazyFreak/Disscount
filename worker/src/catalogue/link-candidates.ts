import type pg from "pg";

import { pairKey } from "./link-groups.js";
import { reviewedPairs, VERDICTS } from "./links.js";

// A chain code that moved to a new barcode while no chain lists the old one any more: the likeliest same product.
const SWITCHES = `
  SELECT ch.code AS chain, o.code, po.key AS member, coalesce(l.product_key, pn.key) AS product, pn.key AS barcode_key,
         o.replaced_on::text AS switched_on,
         o.name AS member_name, n.name AS product_name
  FROM prices.chain_product o
  JOIN prices.chain_product n ON n.chain_id = o.chain_id AND n.code = o.code AND n.replaced_on IS NULL
  JOIN prices.chain ch ON ch.id = o.chain_id
  JOIN prices.product po ON po.id = o.product_id
  JOIN prices.product pn ON pn.id = n.product_id
  LEFT JOIN catalogue.current_link l ON l.member_key = pn.key
  WHERE o.replaced_on IS NOT NULL AND po.id <> pn.id
    AND NOT EXISTS (SELECT 1 FROM prices.chain_product c WHERE c.product_id = po.id AND c.replaced_on IS NULL)
    AND NOT EXISTS (SELECT 1 FROM catalogue.current_link m WHERE m.member_key = po.key OR m.product_key = po.key)
  ORDER BY o.replaced_on DESC, ch.code, o.code`;

interface ICandidate {
  chain: string;
  code: string;
  member: string;
  product: string;
  switchedOn: string;
  memberName: string;
  productName: string;
  similarity: number;
}

function words(name: string | null): Set<string> {
  const folded = (name ?? "")
    .toLowerCase()
    .replaceAll("đ", "d")
    .normalize("NFD")
    .replace(/\p{M}/gu, "");

  return new Set(folded.split(/[^a-z0-9]+/).filter(Boolean));
}

/** Share of words two names have in common (Jaccard), so a renamed pack scores lower than a relabelled barcode. */
export function nameSimilarity(a: string | null, b: string | null): number {
  const left = words(a);
  const right = words(b);
  const union = new Set([...left, ...right]);

  if (union.size === 0) {
    return 0;
  }

  return [...left].filter((word) => right.has(word)).length / union.size;
}

/** Barcode switches nobody has reviewed yet, most similar names first, for the builder to turn into verdicts. */
export async function linkCandidates(
  client: pg.PoolClient,
  reviewed: Set<string> = reviewedPairs(VERDICTS),
): Promise<ICandidate[]> {
  const result = await client.query<{
    chain: string;
    code: string;
    member: string;
    product: string;
    barcode_key: string;
    switched_on: string;
    member_name: string | null;
    product_name: string | null;
  }>(SWITCHES);
  const seen = new Set<string>();

  return result.rows
    .filter((row) => {
      const pair = pairKey(row.member, row.product);

      if (
        reviewed.has(pair) ||
        reviewed.has(pairKey(row.member, row.barcode_key)) ||
        seen.has(pair) ||
        row.member === row.product
      ) {
        return false;
      }

      seen.add(pair);

      return true;
    })
    .map((row) => ({
      chain: row.chain,
      code: row.code,
      member: row.member,
      product: row.product,
      switchedOn: row.switched_on,
      memberName: row.member_name ?? "",
      productName: row.product_name ?? "",
      similarity: nameSimilarity(row.member_name, row.product_name),
    }))
    .sort(
      (a, b) =>
        b.similarity - a.similarity ||
        b.switchedOn.localeCompare(a.switchedOn) ||
        a.member.localeCompare(b.member),
    );
}

/** One header line and one tab-separated line per candidate. */
export function candidatesTsv(candidates: ICandidate[]): string {
  const clean = (value: string) => value.replace(/[\t\n\r]+/g, " ");
  const lines = candidates.map((c) =>
    [
      c.chain,
      c.code,
      c.member,
      c.product,
      c.switchedOn,
      c.similarity.toFixed(2),
      c.memberName,
      c.productName,
    ]
      .map(clean)
      .join("\t"),
  );

  return [
    "chain\tcode\tmember\tproduct\tswitched_on\tsimilarity\tmember_name\tproduct_name",
    ...lines,
  ].join("\n");
}
