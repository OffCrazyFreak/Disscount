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
  "akcij big boca brand can dozat editi grati kom lim limit maxi mini new nova novo pack pakir pak pcs pet plus pump pumpa spray sprej tuba vrec vreci xxl".split(
    " ",
  ),
);

// How many pieces a case holds (`#12`, `(6)`, `-8/1-`) says nothing about the product.
const CASE_COUNTS = /#\s*\d+|\(\d+\)|\bt\d+\*\d+|-\s*\d+\/\d+-/g;

const NUMBER = /(\d+(?:[.,]\d+)?)\s*(kg|gr|g|ml|cl|dl|dag|l)?(?![a-zčćđšž])/g;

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

function stems(name: string): Set<string> {
  return new Set(
    foldText(name)
      .split(" ")
      .filter((word) => word.length >= 3 && !/^\d/.test(word))
      .map((word) => word.slice(0, STEM_LENGTH))
      .filter((stem) => !PACK_WORDS.has(stem)),
  );
}

// Sizes in kilograms or litres, so "500 g" and "0,5 kg" are one number; the rest (SPF 30, 24 wipes) as written.
function numbers(name: string): Set<number> {
  const text = name.toLowerCase().replace(CASE_COUNTS, " ");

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
  const found = new Map<T, number>();

  for (const { name } of listings) {
    for (const trait of traits(name)) {
      found.set(trait, (found.get(trait) ?? 0) + 1 / listings.length);
    }
  }

  return found;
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

function usualSize(listings: IListing[]): string | null {
  const counts = new Map<string, number>();

  for (const { size, unit } of listings) {
    // A piece says nothing about the pack, and many chains sell by the piece.
    if (!size || !unit || unit === "kom") continue;

    const key = `${unit} ${size}`;

    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function sizesDiffer(old: IListing[], next: IListing[]): boolean {
  const [unit, size] = usualSize(old)?.split(" ") ?? [];
  const [nextUnit, nextSize] = usualSize(next)?.split(" ") ?? [];

  if (!size || !nextSize || unit !== nextUnit) return false;

  return Math.abs(Number(size) / Number(nextSize) - 1) > SIZE_TOLERANCE;
}

/** Whether the chains selling two barcodes describe one product: same size, no word or number only one side uses. */
export function describeOneProduct(old: IListing[], next: IListing[]): boolean {
  const oldStems = shares(old, stems);
  const nextStems = shares(next, stems);
  const oldNumbers = shares(old, numbers);
  const nextNumbers = shares(next, numbers);

  return (
    !sizesDiffer(old, next) &&
    !hasOwnTrait(oldStems, nextStems, MAIN_SHARE) &&
    !hasOwnTrait(nextStems, oldStems, MAIN_SHARE) &&
    !(
      hasOwnTrait(oldNumbers, nextNumbers, MAIN_NUMBER_SHARE) &&
      hasOwnTrait(nextNumbers, oldNumbers, MAIN_NUMBER_SHARE)
    ) &&
    ownNamesAgree(old, next)
  );
}
