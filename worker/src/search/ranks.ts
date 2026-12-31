import { TAXONOMY } from "../catalogue/taxonomy.js";
import { foldText } from "./fold.js";

// A name says its type when one of its first three words starts with the first 5 letters of the type's name or terms;
// words under 3 letters ("M&M", "kr") would match nearly any name, so they name nothing.
const STEM_LENGTH = 5;
const MIN_STEM_LENGTH = 3;
const HEAD_WORDS = 3;
const NEVER = "[^\\s\\S]";

/** Each type with a pattern for names that say it, as in "KRUH SA SJEMENKAMA" for bread. */
export function typeNamePatterns(taxonomy = TAXONOMY): {
  types: string[];
  patterns: string[];
} {
  const types: string[] = [];
  const patterns: string[] = [];

  for (const aisle of taxonomy.aisles) {
    for (const type of aisle.types) {
      const stems = new Set(
        [type.hr, ...type.termsHr]
          .map((name) => foldText(name).split(" ")[0] ?? "")
          .filter((word) => word.length >= MIN_STEM_LENGTH)
          .map((word) => word.slice(0, STEM_LENGTH)),
      );

      types.push(type.id);
      patterns.push(
        stems.size === 0
          ? NEVER
          : `^([a-z0-9]+ ){0,${HEAD_WORDS - 1}}(${[...stems].join("|")})`,
      );
    }
  }

  return { types, patterns };
}

// Measured on 15 everyday types (2026-12-12, nDCG at 12 of 0.938 against 0.858 for most chains first): names that say
// the type, then plain products, then most stores. An aisle takes turns between its types, biggest type first. These
// close the search rebuild's CTE list over its "built" rows, so no row is written twice.
// Both ranks run from 1 without gaps, because the backend reads the last one as the number of products.
export const RANKS = `
  typed AS (SELECT * FROM unnest($2::text[], $3::text[]) AS t(type_id, pattern)),
  ranked AS (
    SELECT b.key, b.aisle_id, b.type_id,
           row_number() OVER (PARTITION BY b.type_id
             ORDER BY cardinality(b.variants) > 0 AND EXISTS (
                        SELECT 1 FROM unnest(b.variants) v WHERE v NOT LIKE '@%'),
                      b.folded_name !~ t.pattern, b.stores DESC,
                      cardinality(b.chain_ids) DESC, b.key) AS type_rank,
           count(*) OVER (PARTITION BY b.type_id) AS type_size
    FROM built b
    JOIN typed t ON t.type_id = b.type_id
    WHERE b.type_sure),
  aisled AS (
    SELECT key, type_rank,
           row_number() OVER (PARTITION BY aisle_id ORDER BY type_rank, type_size DESC, type_id, key) AS aisle_rank
    FROM ranked)`;
