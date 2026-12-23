// Below this containment means nothing: a store "K plus" yields "k", inside konzum, kaufland and ktc.
const MIN_CONTAINMENT_LENGTH = 3;

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .trim();
}

function matches(chain: string, pinned: string): boolean {
  if (chain === pinned) return true;
  if (Math.min(chain.length, pinned.length) < MIN_CONTAINMENT_LENGTH) {
    return false;
  }

  return chain.includes(pinned) || pinned.includes(chain);
}

/**
 * The chains a person's pinned stores stand for, or every chain when nothing is pinned, matched as the app does
 * (frontend/src/utils/geo/pinned-stores.ts); contracts/pinned-chain-cases.json tests both.
 */
export function pinnedChains(chains: string[], storeNames: string[]): string[] {
  const pinned = storeNames
    .map((name) => fold(name.trim().split(/\s+/)[0] ?? ""))
    .filter((name) => name.length > 0);

  if (pinned.length === 0) return chains;

  return chains.filter((chain) =>
    pinned.some((name) => matches(fold(chain), name)),
  );
}
