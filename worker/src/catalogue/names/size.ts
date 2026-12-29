import { isOtherMeasure } from "./other-measure.js";

export type SizeUnit = "kg" | "l" | "kom" | "m";

export interface ISize {
  amount: number;
  unit: SizeUnit;
}

// Unit prices are per kg, l, m or piece (NN 59/2026), so every size is kept in one of those.
const UNITS: Record<string, [SizeUnit, number]> = {
  KG: ["kg", 1],
  KILOGRAM: ["kg", 1],
  GR: ["kg", 0.001],
  G: ["kg", 0.001],
  LT: ["l", 1],
  L: ["l", 1],
  ML: ["l", 0.001],
  CL: ["l", 0.01],
  DL: ["l", 0.1],
  M: ["m", 1],
  KOMADA: ["kom", 1],
  KOMAD: ["kom", 1],
  KOM: ["kom", 1],
  KO: ["kom", 1],
  ST: ["kom", 1],
  TBL: ["kom", 1],
  TAB: ["kom", 1],
};

// Names abbreviate with dots, so "JAB.1L" is 1 l; only the chain's quantity column writes ",25" for 0.25.
const NUMBER = String.raw`(\d+(?:[.,]\d+)?)`;
const UNIT = String.raw`(KG|GR|G|LT|ML|CL|DL|L|M|KOMADA|KOMAD|KOM|TBL|TAB)(?![A-ZČĆĐŠŽ\d])`;
// Metres are left out, since "38x8m" is a roll's width and length.
const PACK_UNIT = String.raw`(KG|GR|G|LT|ML|CL|DL|L|KOMADA|KOMAD|KOM|TBL|TAB)(?![A-ZČĆĐŠŽ\d])`;
// "6x150ml", "4 x 0,5L" and "6*50G" are multipacks; "100g/20" and "545/250g" hold pack codes.
const MULTIPACK = new RegExp(
  String.raw`(?<![\d/])(?<!\d[.,])(\d+)\s*[X*]\s*${NUMBER}\s*${PACK_UNIT}`,
);
// A number glued to one letter is a code, as in "TIP C2G", except the weight mark in "E300 G"; "ALL IN 1 TAB" counts none.
const SINGLE = new RegExp(
  String.raw`(?<![\d/X])(?<!(?:^|[^\p{L}])[^\P{L}E])(?<!\bIN\s+)(?<!\d\s?X\s{1,3})(?<!\d[.,])${NUMBER}\s*${UNIT}`,
  "gu",
);
// Gift sets such as "EDT30ML+GEL100ML" have no unit price (NN 105/2026, article 8(2)).
const GIFT_SET =
  /\d\s*(?:ML|M|G|KG|L)?\s*\+\s*[A-Z]*\s*\d+(?:[.,]\d+)?\s*(?:ML|M|G|KG|L)(?![A-Z])/;

// "12/1" is twelve pieces, while "1/1" is one litre or one piece and "-6/1-" a case, which the name cleaner drops; "GN2/1" is a kitchen tray format.
const COUNT =
  /(?<![\d.,/*X-])(?<!-\s+)(?<!\d\s*[X*]\s+)(?<!\bGN\s?)(?<!\bV\.\s*)(\d{1,3}|1000)\s*\/\s*1(?![\d.,/])(?!\s*-)/;
// The litres of a glass, pot or bag say how much it holds.
const CONTAINER =
  /^[^\p{L}]*(?:GARN\. ?|SET |PVC |STAKLEN\p{L}* |PLASTIČN\p{L}* )?(?:ČAŠ|CAS[AE](?!\p{L})|ŠALIC|SALIC|KANT|VRČ|VRC|BOKAL|LONAC|LONČ|LONC|ZDJEL|POSUD|STAKLENK|TERMOS|VREĆ|VREC|BOC[AEU]|BOČIC|TEGL|KRIGL|TANJUR|KOŠ(?!\p{L})|KOŠAR|KANISTAR|BAZEN|RUKSAK|HLADNJAK|BOJLER|KOLICA)/u;

// A cleaner names the dishes it washes. Those nouns do not describe the product being sold.
function withoutCleaningTargets(text: string) {
  return text.replace(
    /(?<!\p{L})(?:PRANJE|ISPIRANJE|ČIŠĆENJE|CISCENJE|(?:SREDSTVO|TEKUĆINA|DETERDŽENT|DETERDZENT)\s+ZA)\s+(?:ČAŠ|ŠALIC|POSUD|ZDJEL|KUTIJ)\p{L}*(?:\s+(?:I\s+)?(?:ČAŠ|ŠALIC|POSUD|ZDJEL|KUTIJ)\p{L}*)*/gu,
    " ",
  );
}

// "Za" before the contents names a canister's use; after them it is part of the product.
function namesContents(title: string) {
  const contents = title.search(
    /ANTIFRIZ|AD ?BLUE|ULJE|TEKU[ĆC]INA|DESTIL|SREDSTVO/u,
  );
  return (
    contents >= 0 && !/(?<!\p{L})ZA(?!\p{L})/u.test(title.slice(0, contents))
  );
}

// Screenwash, soap and sun cream can name the packaging after the contents.
function emptyVessel(title: string) {
  const [lead = "", ...extras] = title.split("+");
  // An extra with its own volume, or soap, means something in the pack is filled.
  if (
    extras.some((extra) =>
      /\d\s*(?:ML|CL|DL|L|KG|G)(?!\p{L})|SAPUN/u.test(extra),
    )
  )
    return false;
  title = lead.trim();
  return (
    /^(?:(?:FERM|RU[ČC]NA|TLA[ČC]NA|VRTNA|AKU\.?|LE[ĐD]NA|BATERIJSKA|STAKLENA|PA\.|ADK|KOOPMAN|PROSPERPLAST)\s+)*PRSKALICA(?!\p{L})/u.test(
      title,
    ) ||
    /^(?:(?:MINI|D[ŽZ]EPNI|STAKL?\.|RU[ČC]NI|KOOPMAN|PROSPERPLAST|PROGARDEN)\s+)*RASPR[ŠS]IVA[ČC](?!\p{L})/u.test(
      title,
    ) ||
    (/^(?:(?:PLASTI[ČC]NI|PET|SHELL|SKLOPIVI|PRIJENOSNI|AUTO OPREMA|CV\.|US\.)\s+)*KANISTER\s+(?:ZA\b|\d)/u.test(
      title,
    ) &&
      !namesContents(title)) ||
    /^(?:FERM\s+)?DOZATOR\s+(?:ZA|SAPUNA|SPR[AE]Y)(?!\p{L})/u.test(title) ||
    /^DR[ŽZ]A[ČC]\s+(?:ZA\s+)?(?:TEK(?:U[ĆC]EG|\.)?\s*)?SAPUNA?(?!\p{L})/u.test(
      title,
    )
  );
}

export function containerCapacity(name: string) {
  const upper = withoutCleaningTargets(name.toLocaleUpperCase("hr"));
  // Packaging before the contents is common on refills. "Za" instead names an empty vessel's use.
  if (
    /^(?:VRE[ĆC]ICA|BOCA|BO[ČC]ICA|KANISTAR)\s+(?!ZA\b)/u.test(upper) &&
    /(?<!\p{L})(?:SAPUN|DETERD|ŠAMPON|SREDSTV|REFILL|PUNJENJ|(?:VODE|SOKA|VINA|PIVA|ULJA|MLIJEKA|JOGURTA|KEFIRA)(?!\p{L}))/u.test(
      upper,
    )
  )
    return false;
  return (
    CONTAINER.test(upper) ||
    emptyVessel(upper.trim()) ||
    // After a "+" these are usually a free gift with a drink.
    /(?<!\p{L})(?:[ČC]AJNIK|TERMOFOR|SHAKER[IS]?|[ŠS]EJKERI?)(?!\p{L})/u.test(
      upper.split("+")[0] ?? "",
    ) ||
    /(?<!\p{L})(?:ČAŠ[AEU]|ŠALIC[AEU]|VR[ČC](?:A|EVI)?|BOKAL[AI]?|POSUD[AEU]|ZDJEL[AEU])(?!\p{L})/u.test(
      upper,
    ) ||
    (/\bKUTIJ[AEU]\b/u.test(upper) &&
      /\b(?:ZA (?:HRANU|ODLAGANJE|SPREMANJE|POHRANU)|S KOTA[ČC]IMA|ORGANIZATOR|STORAGE)\b/u.test(
        upper,
      ))
  );
}

// Three decimals before grams or millilitres are thousands: "1.500 G", "2,772mL".
const THOUSANDS =
  /(?<![\p{L}\d.,])([1-9]\d?)[.,](\d{3})(?=\s*(?:GR?|ML)(?![A-ZČĆĐŠŽ]))/gu;

function toNumber(text: string): number {
  return Number(text.replace(",", "."));
}

function sized(amount: number, unit: string): ISize | null {
  const [base, factor] = UNITS[unit] ?? [];
  if (!base || !factor || !(amount > 0)) return null;

  const value = Math.round(amount * factor * 1_000_000) / 1_000_000;

  // A size that rounds to nothing or passes what the column holds is a typo, never a pack.
  if (!(value > 0) || value >= 100_000) return null;

  return base === "kom" && !Number.isInteger(value)
    ? null
    : { amount: value, unit: base };
}

function isPackSize(text: string, match: RegExpExecArray): boolean {
  const [whole, number, unit] = match;

  return !isOtherMeasure({
    number: number!,
    unit: unit!,
    before: text.slice(0, match.index),
    after: text.slice(match.index + whole.length),
  });
}

export function packCount(name: string): number {
  const text = name.toLocaleUpperCase("hr").replaceAll("×", "X");
  return Number(
    MULTIPACK.exec(text)?.[1] ??
      /(?<![\d.,])(\d+)\s*-?\s*PACK\b/.exec(text)?.[1] ??
      1,
  );
}

/** The pack size a chain's product name states, or null when it states none or several. */
export function sizeFromName(name: string): ISize | null {
  const size = readPackSize(name);
  return size === "ambiguous" ? null : size;
}

// Returning ambiguous also stops a case quantity or unit price from restoring a false measurement.
function specification(text: string) {
  if (
    /\d\s*(?:ML|L)\b/u.test(text) &&
    /\b(?:LAMPIC[AE]|T\.?\s*PAP(?:IR)?|TOALETNI PAPIR)\b/u.test(text)
  )
    return true;
  if (/\bVRE[ĆC]IC[AE]\b/u.test(text) && /\b[A-Z]+\d+-\d+G\b/u.test(text))
    return true;
  return (
    /\b(?:SVJETILJK[AE]|RASVJETA)\b/u.test(text) && /\b3\s*\/\s*1\b/u.test(text)
  );
}

/** A missing size allows a retailer fallback. Several different sizes do not. */
export function readPackSize(name: string): ISize | null | "ambiguous" {
  const text = name
    .toLocaleUpperCase("hr")
    .replaceAll("×", "X")
    .replace(THOUSANDS, "$1$2");
  if (GIFT_SET.test(text) || specification(text) || toiletrySet(text))
    return "ambiguous";

  const count = Number(COUNT.exec(text)?.[1] ?? 0);
  const pieces: ISize | null =
    count > 1 ? { amount: count, unit: "kom" } : null;

  // Reverse multipliers also describe wholesale cases. Require a matching pack label.
  const reverse =
    /(?<![\d.,])(\d+(?:[.,]\d+)?)\s*(ML|G|KG|L)\s*X\s*(\d+)\s+(?:(\d+)\s*)?PACK\b/.exec(
      text,
    );
  if (reverse) {
    if (reverse[4] && reverse[4] !== reverse[3]) return "ambiguous";
    const rest = text.replace(reverse[0], " ");
    return checkedTotal(
      rest,
      sized(toNumber(reverse[1]!) * Number(reverse[3]), reverse[2]!),
    );
  }

  const multi = MULTIPACK.exec(text);

  if (multi) return multipliedSize(text, multi);
  return singleMeasure(text, pieces);
}

function multipliedSize(
  text: string,
  multi: RegExpExecArray,
): ISize | null | "ambiguous" {
  // "2x125g + 2x100g" holds two packs, so any other size besides the multipack's own leaves it unknown.
  const rest =
    text.slice(0, multi.index) +
    " " +
    text.slice(multi.index + multi[0].length);

  const [, packs, number, unit] = multi;
  const isPack = !isOtherMeasure({
    number: number!,
    unit: unit!,
    before: text.slice(0, multi.index),
    after: text.slice(multi.index + multi[0].length),
  });

  return isPack
    ? checkedTotal(rest, sized(Number(packs) * toNumber(number!), unit!))
    : null;
}

// Equal amounts joined by "i" can be separate items.
function isMarkedTotal(rest: string, match: RegExpExecArray) {
  const before = rest.slice(0, match.index).trimEnd();
  const after = rest.slice(match.index + match[0].length).trimStart();
  return (
    (before.endsWith("(") && after.startsWith(")")) ||
    /\b(?:UKUPNO|TOTAL)\s*:?$/.test(before)
  );
}

function checkedTotal(
  rest: string,
  total: ISize | null,
): ISize | null | "ambiguous" {
  if (MULTIPACK.test(rest)) return "ambiguous";
  for (const match of rest.matchAll(SINGLE)) {
    if (!isMarkedTotal(rest, match)) return "ambiguous";
    const repeated = sized(toNumber(match[1]!), match[2]!);
    if (
      !total ||
      repeated?.unit !== total.unit ||
      repeated.amount !== total.amount
    )
      return "ambiguous";
  }
  return total;
}

function toiletries(text: string) {
  const words = text.match(
    /(?<!\p{L})(?:GEL|[ŠS]AMPON|BALZAM|KREMA|LOSION|LOS(?=\.))(?!\p{L})/gu,
  );
  return words?.map((word) =>
    word.replace("Š", "S").replace(/^LOS$/, "LOSION"),
  );
}

// Cleaning gels share words with body care, but their volumes add up.
function cleaningProduct(text: string) {
  return /(?<!\p{L})(?:WC|VODO(?!OTPOR))/u.test(text);
}

function toiletrySet(text: string) {
  // Cleaning gels and "shower + lotion" bottles are not sets of toiletries.
  const set = /\b(?:SET|POKLON|GIFT)\b/.test(text);
  if (cleaningProduct(text)) return false;
  if (!set && /SHOWER\s*\+\s*LOSION/u.test(text)) return false;
  if (
    !set &&
    (!text.includes("+") ||
      /\b[23][\s\p{Pd}]*(?:U|IN)[\s\p{Pd}]*1\b/u.test(text))
  )
    return false;
  const parts = text.split(set ? /\+|\s+(?:I|AND|&)\s+/ : "+");
  if (!set && showerGelAndShampoo(parts)) return false;
  return parts.filter(toiletries).length > 1;
}

// Shower gel and shampoo sharing one trailing volume are a single two-in-one bottle.
function showerGelAndShampoo([first, second, ...rest]: string[]) {
  if (!first || !second || rest.length || /\d\s*M?L(?!\p{L})/u.test(first))
    return false;
  const words = [first, second].flatMap((part) => toiletries(part) ?? []);
  return (
    /TU[ŠS]/u.test(first + second) &&
    [...new Set(words)].sort().join() === "GEL,SAMPON"
  );
}

// A bilingual label can repeat both the product and its volume.
function separateToiletries(text: string, sizes: RegExpExecArray[]) {
  if (sizes.length < 2 || cleaningProduct(text)) return false;

  let start = 0;
  let first: string[] | undefined;
  for (const match of sizes) {
    const item = toiletries(text.slice(start, match.index));
    if (first && item && !first.some((word) => item.includes(word)))
      return true;
    first ??= item;
    start = match.index + match[0].length;
  }
  return false;
}

function singleMeasure(
  text: string,
  pieces: ISize | null,
): ISize | null | "ambiguous" {
  const packs = /(?<![\d.,])(\d+)\s*-?\s*PACK\b/.exec(text);
  const measures = [...text.matchAll(SINGLE)];
  const sizes = measures.filter((match) => isPackSize(text, match));
  const found = sizes.map((match) => sized(toNumber(match[1]!), match[2]!));
  // Beside a width or code in metres, the other number is often a leash's load or an article code.
  if (measures.some((match) => match[2] === "M" && !sizes.includes(match)))
    return pieces;

  const distinct = new Set(
    found.map((size) => size && `${size.amount} ${size.unit}`),
  );

  if (found.length === 0) return pieces;
  if (distinct.size !== 1 || !found[0]) return "ambiguous";
  if (separateToiletries(text, sizes)) return "ambiguous";
  if (found[0].unit === "l" && containerCapacity(text)) return pieces;

  // "1L DUKAT 6 PACK" is six litres.
  return packs
    ? sized(Number(packs[1]) * found[0].amount, found[0].unit.toUpperCase())
    : found[0];
}

/** The size from a chain's own quantity and unit columns, such as ",25" in kg, "0.08 kg" or "500 G". */
export function sizeFromQuantity(
  quantity: string | null,
  unit: string | null,
): ISize | null {
  const text = (quantity ?? "").trim().toLocaleUpperCase("hr");
  const own = /^(\d+(?:[.,]\d+)?|[.,]\d+)\s*([A-Z]+)$/.exec(text);
  if (own) return sized(toNumber(own[1]!), own[2]!);

  const code = /^[A-Za-z]+/
    .exec((unit ?? "").trim())?.[0]
    .toLocaleUpperCase("hr");
  if (!/^(\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text) || !code) return null;

  return sized(toNumber(text), code);
}

/** A size implied by price over unit price, when the unit column names kg or l; "KOM" says nothing of what it is per. */
export function sizeInBase(amount: number, unit: string | null): ISize | null {
  const code = /^[A-Za-z]+/
    .exec((unit ?? "").trim())?.[0]
    .toLocaleUpperCase("hr");
  const base = code ? UNITS[code]?.[0] : undefined;

  return base === "kg" || base === "l"
    ? sized(amount, base.toUpperCase())
    : null;
}
