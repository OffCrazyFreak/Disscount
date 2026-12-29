import {
  CLOTHING_SIZE,
  HOSIERY,
  PAIRS,
  SHORT_PAIRS,
  PIECES,
} from "../catalogue/names/pair-count.js";
import { foldSql } from "./fold.js";

// A size can disappear from the card when shops disagree. Keep the retailer's count in that case.
const MODEL =
  "(?:(?:[a-z]+[0-9]+|[0-9]{3,})-[a-z0-9]{2,}|[a-z]{1,5}-[0-9]{3,}|[a-z]{1,5}[0-9]*-[0-9]+(?:-[a-z0-9]+)+|[a-z]{1,5}[0-9]+)";
const DIMENSION =
  "[0-9]+(?:[.,][0-9]+)?(?: *[x×] *[0-9]+(?:[.,][0-9]+)?){1,2} *(?:mm|cm|m)?";
const LENGTH = "[0-9]+(?:[.,][0-9]+)? *(?:mm|cm|m)";
const MULTI = "[0-9]+ *[x×*] *[0-9]+(?:[.,][0-9]+)? *(?:g|kg|ml|l)";
const COUNT = `(?:${PIECES}|[0-9]+ *pac?k)`;
const WORD = "[a-z]{5,}|rtr";
// Names glue words to sizes ("PET0,5L", "JAB.1L") and sizes to counts ("100gx3").
const UNIT_END = "(?![a-wyz0-9]|x[a-z])";
const QUANTITY = String.raw`(?:^|[^0-9.,]|[^0-9][.,])([0-9]+(?:[.,][0-9]+)?) *(kilogram|kg|gr|g|ml|cl|dl|litara|litra|lit|lt|l)${UNIT_END}`;

// "4*4,5cm" and "4 x 4.5 cm" must give the same lengths, so the sizes are spaced apart first.
function spacedSizes(text: string) {
  return String.raw`regexp_replace(${text}, '([0-9]) *[x×*] *(?=[0-9])', '\1 x ', 'g')`;
}

// In grams or millilitres, so "0,2 l" and "200 ml" match; "1.500 g" is thousands, as when sizing.
function quantitiesSql(text: string) {
  const whole = String.raw`regexp_replace(translate(${text}, U&'\00A0\202F', '  '), '(^|[^a-z0-9.,])([1-9][0-9]?)[.,]([0-9]{3})(?= *(gr?|ml)${UNIT_END})', '\1\2\3', 'g')`;

  return String.raw`SELECT replace(m[1], ',', '.')::numeric
      * CASE WHEN m[2] IN ('g','gr','ml') THEN 1 WHEN m[2] = 'cl' THEN 10 WHEN m[2] = 'dl' THEN 100 ELSE 1000 END,
      m[2] IN ('ml','cl','dl') OR m[2] LIKE 'l%'
    FROM regexp_matches(${whole}, '${QUANTITY}', 'g') m`;
}

function pairPattern(context: string) {
  return String.raw`CASE WHEN ${foldSql(context)} ~ '\m(?:${HOSIERY})\M'
    THEN '\m(?:${PAIRS}|${SHORT_PAIRS})\M' ELSE '\m${PAIRS}\M' END`;
}

export function hasPairsSql(names: string) {
  return `${foldSql(names)} ~ (${pairPattern(names)})`;
}

export function keepsDetails(
  original: string,
  proposed: string,
  brand: string,
  size: string,
  pairEvidence = original,
) {
  const source = spacedSizes(foldSql(original));
  const target = spacedSizes(foldSql(`concat_ws(' ', ${proposed}, ${brand})`));
  // Checking separate patterns avoids running the expensive dimension match on every product.
  const facts = [
    [WORD, "true"],
    [MODEL, `${original} ~ '[0-9]'`],
    [LENGTH, `${original} ~* 'm'`],
    [MULTI, `${original} ~ '[xX×*]'`],
    [DIMENSION, `${original} ~ '[xX×*]'`],
    [COUNT, `${original} ~ '[0-9]'`],
  ].map(
    ([pattern, relevant]) =>
      String.raw`SELECT regexp_matches(${source}, '\m(?:${pattern})\M', 'g') AS fact, '\m(?:${pattern})\M' AS pattern WHERE ${relevant}`,
  );
  // The whole code only: "ART-015" is not found in "ART-015-999".
  const apart = String.raw`'(^|[^-a-z0-9])' || regexp_replace(fact[1], '^([a-z]+)-?', '\1[ .-]*') || '(?![a-z0-9]|[-./][a-z0-9])'`;
  const evidence = foldSql(pairEvidence);
  const title = foldSql(proposed);
  const pattern = pairPattern(`concat_ws(' | ', ${pairEvidence}, ${proposed})`);
  const clothing = String.raw`'\m${CLOTHING_SIZE}\M'`;
  const sizes = (text: string) =>
    String.raw`ARRAY(SELECT DISTINCT regexp_replace(regexp_replace(m[1], '\s', '', 'g'), '^v\.(?=[0-9]{2,}/[0-9]{2,}$)', '') AS token
      FROM regexp_matches(${text}, ${clothing}, 'g') m ORDER BY token)`;
  const tokens = (text: string, match: string) =>
    `ARRAY(SELECT DISTINCT regexp_replace(m[1], '[^a-z0-9]', '', 'g') AS token FROM regexp_matches(${text}, ${match}, 'g') m ORDER BY token)`;

  return String.raw`(CASE WHEN ${pairEvidence} ~* '\mv\.\s*[0-9]+/[0-9]+' OR ${proposed} ~* '\mv\.\s*[0-9]+/[0-9]+'
    THEN ${sizes(evidence)} = ${sizes(title)}
    ELSE true END) AND (CASE WHEN ${pairEvidence} ~* '[0-9][^a-z0-9|]*p' OR ${proposed} ~* '[0-9][^a-z0-9|]*p'
    THEN ${tokens(evidence, pattern)} = ${tokens(title, pattern)}
      AND (${title} !~ (${pattern}) OR ${title} !~ '\m${PIECES}\M')
    ELSE true END)
    -- A card without a size has only the title to say how much is in the pack.
    AND (${size} IS NOT NULL OR NOT EXISTS (${quantitiesSql(source)} EXCEPT ${quantitiesSql(target)}))
    AND NOT EXISTS (
    SELECT 1 FROM (${facts.join(" UNION ALL ")}) AS facts
    WHERE CASE
      WHEN fact[1] ~ '^[a-z]+$' THEN
        fact[1] NOT IN ('laktoze','glutena','secera','komada','gratis','akcija','offert','offertissima')
        AND position(' ' || left(fact[1], 4) in ' ' || regexp_replace(${target}, '[^a-z0-9]+', ' ', 'g')) = 0
      WHEN fact[1] ~ '^${PIECES}$' AND ${size}[1] = 'kom'
        AND ${target} !~ '\m${COUNT}\M'
        AND substring(fact[1] from '^[0-9]+')::numeric = ${size}[2]::numeric THEN false
      -- "PEN68" may be written "Pen 68". One letter is too little, since "x5" would match "2 x 5".
      WHEN fact[1] ~ '^[a-z]{2,}-?[0-9]+$'
        AND ${target} ~ (${apart})
        -- "SPF 50+" is a different strength from "SPF50".
        AND (${target} ~ (${apart} || ' *\+')) = (${source} ~ ('\m' || fact[1] || ' *\+')) THEN false
      ELSE NOT EXISTS (
        SELECT 1 FROM regexp_matches(${target}, facts.pattern, 'g') AS kept
        WHERE translate(fact[1],'×*, ','xx.') = translate(kept[1],'×*, ','xx.'))
    END)`;
}
