import { foldText } from "../search/fold.js";

export interface IListing {
  chain: number;
  name: string;
  size: number | null;
  unit: string | null;
}

const MAIN_SHARE = 0.5;
const MAIN_NUMBER_SHARE = 0.4;
const STRAY_SHARE = 0.1;
const SAME_CHAIN_OVERLAP = 0.5;
const SIZE_TOLERANCE = 0.02;

// Chains cut and inflect words, so two are the same word when they start alike.
const STEM_LENGTH = 5;

// Words about the pack or the season, which differ between chains for one product.
const PACK_WORDS = new Set(
  "akcij big boca brand can dozat editi grati kom limit new nova novo pack pakir pak pcs pet pump pumpa spray sprej tuba vrec vreci".split(
    " ",
  ),
);

// How many pieces a case holds (`#12`, `(6)`, `-8/1-`) says nothing about the product.
const CASE_COUNTS = /#\s*\d+|\(\d+\)|\bt\d+\*\d+|-\s*\d+\/\d+-/g;

// "12/1" is how chains write 12 pieces in 1 pack.
const PIECES_PER_PACK = /(\d+)\/1(?![.,]?\d)/g;

// Every number, with its size unit when the letters after it are one: "20KOM" is 20 and "6x0,5L" is 6 and 0.5 litres.
const NUMBER =
  /(\d+(?:[.,]\d+)?)\s*(?:(kg|gr|g|ml|cl|dl|dag|l)(?![a-zčćđšž]))?/g;

const IN_BASE: Record<string, number> = {
  kg: 1,
  gr: 0.001,
  g: 0.001,
  dag: 0.01,
  l: 1,
  dl: 0.1,
  cl: 0.01,
  ml: 0.001,
};

// Clothing and nappy sizes: "s" only at the end, as it is Croatian for "with", and "l" after a number is litres.
const LETTER_SIZE =
  /(?<!\p{L})(?:(?:(?<!\d)\d)?x+[sl]|m|s(?=\s*$)|(?<!\d[.,]?\s*)l)(?!\p{L})/giu;

function letterSizes(name: string): string[] {
  return [...name.matchAll(LETTER_SIZE)].map(([size]) => size.toLowerCase());
}

function stems(name: string): Set<string> {
  const words = foldText(name)
    .split(" ")
    .filter((word) => word.length >= 3 && !/^\d/.test(word))
    .map((word) => word.slice(0, STEM_LENGTH))
    .filter((stem) => !PACK_WORDS.has(stem));

  return new Set([...words, ...letterSizes(name)]);
}

// Sizes in kilograms or litres, so "500 g" and "0,5 kg" are one number; the rest (SPF 30, 24 wipes) as written.
function numbers(name: string): Set<number> {
  const text = name
    .toLowerCase()
    .replace(CASE_COUNTS, " ")
    .replace(PIECES_PER_PACK, "$1");

  return new Set(
    [...text.matchAll(NUMBER)].map(([, value, unit]) => {
      const amount = Number(value!.replace(",", "."));

      return unit
        ? Math.round(amount * IN_BASE[unit]! * 10_000) / 10_000
        : amount;
    }),
  );
}

/** For each trait of the listings' names, the share of listings that have it. */
function shares<T>(
  listings: IListing[],
  traits: (name: string) => Set<T>,
): Map<T, number> {
  const counts = new Map<T, number>();

  for (const { name } of listings) {
    for (const trait of traits(name)) {
      counts.set(trait, (counts.get(trait) ?? 0) + 1);
    }
  }

  return new Map(
    [...counts].map(([trait, count]) => [trait, count / listings.length]),
  );
}

/** Whether many listings on one side have a trait that almost none on the other side has. */
function hasOwnTrait<T>(
  side: Map<T, number>,
  other: Map<T, number>,
  share: number,
): boolean {
  return [...side].some(
    ([trait, part]) => part >= share && (other.get(trait) ?? 0) <= STRAY_SHARE,
  );
}

function overlap(a: Set<string>, b: Set<string>): number {
  const all = new Set([...a, ...b]);

  return [...a].filter((stem) => b.has(stem)).length / Math.max(1, all.size);
}

function sameNumbers(a: Set<number>, b: Set<number>): boolean {
  return a.size === b.size && [...a].every((n) => b.has(n));
}

// One chain's own two names are the best evidence, since its way of shortening words is the same in both.
function ownNamesAgree(old: IListing[], next: IListing[]): boolean {
  return old.every((a) =>
    next
      .filter((b) => b.chain === a.chain)
      .every((b) => {
        const mine = numbers(a.name);
        const theirs = numbers(b.name);

        return (
          overlap(stems(a.name), stems(b.name)) >= SAME_CHAIN_OVERLAP &&
          (mine.size === 0 || theirs.size === 0 || sameNumbers(mine, theirs))
        );
      }),
  );
}

interface ISizeVote {
  unit: string;
  size: number;
  chains: Set<number>;
}

function sizeVotes(listings: IListing[]): ISizeVote[] {
  const votes = new Map<string, ISizeVote>();

  for (const { chain, size, unit } of listings) {
    // A piece says nothing about the pack, and many chains sell by the piece.
    if (!size || !unit || unit === "kom") continue;

    const key = `${unit} ${size}`;
    const vote = votes.get(key) ?? { unit, size, chains: new Set() };

    vote.chains.add(chain);
    votes.set(key, vote);
  }

  return [...votes.values()].sort((a, b) => b.chains.size - a.chains.size);
}

// The size most chains give; when sizes tie, all of them must fit, so the answer never hangs on the row order.
function usualSizes(listings: IListing[]): ISizeVote[] {
  const votes = sizeVotes(listings);

  return votes.filter((vote) => vote.chains.size === votes[0]!.chains.size);
}

function sizesDiffer(old: IListing[], next: IListing[]): boolean {
  const theirs = usualSizes(next);

  return usualSizes(old).some((a) =>
    theirs.some(
      (b) =>
        a.unit === b.unit && Math.abs(a.size / b.size - 1) > SIZE_TOLERANCE,
    ),
  );
}

/**
 * A number one side usually gives and the other lacks counts only where the other side gives numbers too: "6x0,5 L"
 * against "0,5 L" is a pack, while a name with no number at all was just shortened.
 */
function numbersDiffer(old: IListing[], next: IListing[]): boolean {
  const givesNumbers = (side: IListing[]) =>
    side.filter(({ name }) => numbers(name).size > 0).length >=
    side.length * MAIN_SHARE;
  const a = shares(old, numbers);
  const b = shares(next, numbers);

  return (
    (hasOwnTrait(a, b, MAIN_NUMBER_SHARE) && givesNumbers(next)) ||
    (hasOwnTrait(b, a, MAIN_NUMBER_SHARE) && givesNumbers(old))
  );
}

/** Whether the chains selling two barcodes describe one product: same size, no word or number only one side uses. */
export function describeOneProduct(old: IListing[], next: IListing[]): boolean {
  const oldStems = shares(old, stems);
  const nextStems = shares(next, stems);

  return (
    !sizesDiffer(old, next) &&
    !hasOwnTrait(oldStems, nextStems, MAIN_SHARE) &&
    !hasOwnTrait(nextStems, oldStems, MAIN_SHARE) &&
    !numbersDiffer(old, next) &&
    ownNamesAgree(old, next)
  );
}
