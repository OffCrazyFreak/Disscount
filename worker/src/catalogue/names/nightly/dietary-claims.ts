// A cleaned name may not add a "bez glutena" style claim that no store wrote.
const CLAIMS = [
  {
    kind: "gluten",
    claim:
      /bezgluten|glutenfree|glutenfrei|senzaglutine|bezlaktozeiglutena|bezseceraiglutena/,
    stem: /bezgl(?!av|utam)|bezlak[a-z]*iglu|glutfree/,
  },
  {
    kind: "lactose",
    claim: /bezlaktoz|lactosefree|laktosefrei|bezglutenailaktoze/,
    stem: /bezlak(?!a)|bezgl[a-z]*ilak/,
  },
  { kind: "egg", claim: /bezjaja|eggfree/, stem: /bezjaj/ },
  { kind: "milk", claim: /bezmlijeka|milkfree/, stem: /bezmlij/ },
  { kind: "sesame", claim: /bezsezama|sesamefree/, stem: /bezsez/ },
];

const ITEM = "(?:glutena|laktoze|jaja|mlijeka|sezama|šećera)";
const LIST = new RegExp(
  `(?<![\\p{L}\\p{N}_])bez\\s+(${ITEM}(?:(?:\\s*[,/&+]\\s*|\\s+i\\s+)${ITEM})+)(?![\\p{L}\\p{N}_])`,
  "giu",
);

// "Gluten & lactose free" claims both too.
const ENGLISH_PAIR =
  /\b(gluten|lactose)\s*(?:&|and|,)\s*(?=(?:gluten|lactose)[\s-]*free)/gi;

// "bez glutena i laktoze" claims both.
function normalized(text: string) {
  return text
    .replace(ENGLISH_PAIR, "$1 free ")
    .replace(
      LIST,
      (_, items: string) =>
        `bez ${items.replace(/\s*[,/&+]\s*|\s+i\s+/gi, " bez ")}`,
    )
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
}

export function hasUnsupportedClaim(name: string, storeNames: string[]) {
  const cleaned = normalized(name);
  const sources = storeNames.map(normalized);

  return CLAIMS.some(
    ({ claim, stem }) =>
      claim.test(cleaned) &&
      !sources.some((source) => claim.test(source) || stem.test(source)),
  );
}
