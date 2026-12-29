import {
  parseAddress,
  streetsMatch,
  type IParsedAddress,
} from "../address-key.js";

// Words match only when their first three letters agree (see isPrefixPair), so that key is safe.
const STEM = 3;

export interface IStreetIndex {
  /** A street entry's tokens, plus the targets whose street it may be. */
  match(streetName: string): { tokens: string[]; targets: number[] } | null;
}

/** Street name tokens, with a sentinel number so a trailing digit stays a word. */
function streetTokens(streetName: string): string[] {
  return parseAddress(`${streetName} 0`).tokens;
}

export function createStreetIndex(parsed: IParsedAddress[]): IStreetIndex {
  const byStem = new Map<string, number[]>();

  parsed.forEach((address, index) => {
    if (!address.number) return;

    for (const token of address.tokens) {
      const stem = token.slice(0, STEM);
      const list = byStem.get(stem);

      if (list) list.push(index);
      else byStem.set(stem, [index]);
    }
  });

  return {
    match(streetName) {
      const tokens = streetTokens(streetName);
      const candidates = new Set<number>();

      for (const token of tokens) {
        for (const index of byStem.get(token.slice(0, STEM)) ?? []) {
          candidates.add(index);
        }
      }

      // Initials count, as in the locator matching: "Lj. Gaja" is "Ljudevita Gaja".
      const targets = [...candidates].filter((index) =>
        streetsMatch(parsed[index]!.tokens, tokens, true),
      );

      return targets.length > 0 ? { tokens, targets } : null;
    },
  };
}
