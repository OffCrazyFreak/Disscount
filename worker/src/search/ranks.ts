import type pg from "pg";

import { TAXONOMY } from "../catalogue/taxonomy.js";
import { foldText } from "./fold.js";

// A name says its type when one of its first three words starts with the first 5 letters of the type's name or terms.
const STEM_LENGTH = 5;
const HEAD_WORDS = 3;

/** Each type with a pattern for names that say it, as in "KRUH SA SJEMENKAMA" for bread. */
function typeNamePatterns(): { types: string[]; patterns: string[] } {
  const types: string[] = [];
  const patterns: string[] = [];

  for (const aisle of TAXONOMY.aisles) {
    for (const type of aisle.types) {
      const stems = new Set(
        [type.hr, ...type.termsHr]
          .map((name) => foldText(name).split(" ")[0]?.slice(0, STEM_LENGTH))
          .filter((stem): stem is string => Boolean(stem)),
      );

      types.push(type.id);
      patterns.push(
        `^([a-z0-9]+ ){0,${HEAD_WORDS - 1}}(${[...stems].join("|")})`,
      );
    }
  }

  return { types, patterns };
}

// Measured on 15 everyday types (2026-12-12, nDCG at 12 of 0.938 against 0.858 for most chains first): names that say
// the type, then plain products, then most stores. An aisle takes turns between its types, biggest type first.
const RANK = `
  WITH typed AS (SELECT * FROM unnest($1::text[], $2::text[]) AS t(type_id, pattern)),
  ranked AS (
    SELECT s.key, s.aisle_id,
           row_number() OVER (PARTITION BY s.type_id
             ORDER BY cardinality(s.variants) > 0, s.folded_name !~ t.pattern, s.stores DESC,
                      cardinality(s.chain_ids) DESC, s.key) AS type_rank,
           count(*) OVER (PARTITION BY s.type_id) AS type_size, s.type_id
    FROM prices.search_product s
    JOIN typed t ON t.type_id = s.type_id
    WHERE s.type_sure),
  aisled AS (
    SELECT key, type_rank,
           row_number() OVER (PARTITION BY aisle_id ORDER BY type_rank, type_size DESC, type_id, key) AS aisle_rank
    FROM ranked)
  UPDATE prices.search_product s SET type_rank = a.type_rank, aisle_rank = a.aisle_rank
  FROM aisled a WHERE s.key = a.key`;

/** Orders every sure product within its type and its aisle, for the category pages' paging by index. */
export async function rankCategories(client: pg.PoolClient): Promise<number> {
  const { types, patterns } = typeNamePatterns();
  const result = await client.query(RANK, [types, patterns]);

  return result.rowCount ?? 0;
}
