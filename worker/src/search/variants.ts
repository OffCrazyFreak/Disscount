// Special variants listed below plain products unless a search asks for them (owner, 2026-12-12): one folded word start
// each, matched at a word start of the folded name; the backend reads the ones a product holds from the search table.
// A change applies at the next search rebuild; set prices.search_state.rebuilt_at to -infinity to force one sooner.
const SPECIAL_VARIANTS = [
  "bez glu",
  "glute",
  "protein",
  "vegan",
  "bez laktoz",
  "lactose free",
  "sugar free",
  "sugarfree",
  "keto",
  "low carb",
  "bez secer",
];

// Two chains can name one thing in two ways; the backend takes either spelling for both (SearchVariants.java).
const OTHER_SPELLINGS = {
  glute: "bez glu",
  "lactose free": "bez laktoz",
  "sugar free": "bez secer",
  sugarfree: "bez secer",
};

/** One spelling for each variant in SQL, so the chains naming it are counted together. */
export function sameVariant(variant: string): string {
  const cases = Object.entries(OTHER_SPELLINGS).map(
    ([other, spelling]) => `WHEN '${other}' THEN '${spelling}'`,
  );

  return `CASE ${variant} ${cases.join(" ")} ELSE ${variant} END`;
}

/** A quick first test in SQL: the pattern alone took over a minute on every chain's title (dev, 2026-12-28). */
export function mayHoldVariant(foldedName: string): string {
  const parts = SPECIAL_VARIANTS.map(
    (variant) => `'%${variant.replaceAll(" ", "%")}%'`,
  );

  return `${foldedName} LIKE ANY (ARRAY[${parts.join(", ")}])`;
}

/** A PostgreSQL pattern catching each variant at a word start of a folded name. */
export function variantPattern(): string {
  return `\\m(${SPECIAL_VARIANTS.join("|")})`;
}
