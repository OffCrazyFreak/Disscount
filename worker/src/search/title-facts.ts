import { foldSql } from "./fold.js";

// A size can disappear from the card when shops disagree. Keep the retailer's count in that case.
const MODEL =
  "(?:(?:[a-z]+[0-9]+|[0-9]{3,})-[a-z0-9]{2,}|[a-z]{1,5}-[0-9]{3,}|[a-z]{1,5}[0-9]*-[0-9]+(?:-[a-z0-9]+)+|[a-z]{1,5}[0-9]+)";
const DIMENSION =
  "[0-9]+(?:[.,][0-9]+)?(?: *[x×] *[0-9]+(?:[.,][0-9]+)?){1,2} *(?:mm|cm|m)?";
const LENGTH = "[0-9]+(?:[.,][0-9]+)? *(?:mm|cm)";
const MULTI = "[0-9]+ *[x×*] *[0-9]+(?:[.,][0-9]+)? *(?:g|kg|ml|l)";
const COUNT = "[0-9]+ *(?:kom(?:ada)?|par[ai]?|pac?k|/ *1)";
const WORD = "[a-z]{5,}|rtr";

export function keepsDetails(
  original: string,
  proposed: string,
  brand: string,
  size: string,
) {
  const source = foldSql(original);
  const target = foldSql(`concat_ws(' ', ${proposed}, ${brand})`);
  // Checking separate patterns avoids running the expensive dimension match on every product.
  const facts = [
    [WORD, "true"],
    [MODEL, `${original} ~ '[0-9]'`],
    [LENGTH, `${original} ~* '[cm]m'`],
    [MULTI, `${original} ~ '[xX×*]'`],
    [DIMENSION, `${original} ~ '[xX×]'`],
    [COUNT, `${original} ~ '[0-9]'`],
  ].map(
    ([pattern, relevant]) =>
      String.raw`SELECT regexp_matches(${source}, '\m(?:${pattern})\M', 'g') AS fact, '\m(?:${pattern})\M' AS pattern WHERE ${relevant}`,
  );
  return String.raw`NOT EXISTS (
    SELECT 1 FROM (${facts.join(" UNION ALL ")}) AS facts
    WHERE CASE
      WHEN fact[1] ~ '^[a-z]+$' THEN
        fact[1] NOT IN ('laktoze','glutena','secera','komada','gratis','akcija','offert','offertissima')
        AND position(' ' || left(fact[1], 4) in ' ' || regexp_replace(${target}, '[^a-z0-9]+', ' ', 'g')) = 0
      WHEN fact[1] ~ '^[0-9]+ *(?:kom(?:ada)?|/ *1)$' AND ${size}[1] = 'kom'
        AND ${target} !~ '\m${COUNT}\M'
        AND substring(fact[1] from '^[0-9]+')::numeric = ${size}[2]::numeric THEN false
      ELSE NOT EXISTS (
        SELECT 1 FROM regexp_matches(${target}, facts.pattern, 'g') AS kept
        WHERE translate(fact[1],'×*, ','xx.') = translate(kept[1],'×*, ','xx.'))
    END)`;
}
