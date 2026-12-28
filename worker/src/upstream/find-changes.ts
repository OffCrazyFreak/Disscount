import type { Inventory } from "./inventory.js";

export interface IUpstreamChange {
  /** The whole message; the same change always reads the same, so it stays one issue. */
  title: string;
  sources: string[];
}

function missingFrom(parts: string[], others: string[]): string[] {
  const known = new Set(others);

  return parts.filter((part) => !known.has(part));
}

/** A whole new or lost file says enough without its columns. */
function withoutPartsOf(parts: string[]): string[] {
  return parts.filter(
    (part) => !parts.some((other) => part.startsWith(`${other}: `)),
  );
}

/** Parts that came or went in a source seen before; a source seen for the first time has nothing to compare with. */
export function findChangedParts(
  seen: Inventory,
  current: Inventory,
): IUpstreamChange[] {
  const sourcesByTitle = new Map<string, string[]>();

  function note(title: string, source: string) {
    sourcesByTitle.set(title, [...(sourcesByTitle.get(title) ?? []), source]);
  }

  for (const [source, parts] of Object.entries(current)) {
    if (!Object.hasOwn(seen, source)) continue;

    const before = seen[source]!;

    for (const part of withoutPartsOf(missingFrom(parts, before))) {
      note(`cijene.dev added ${part}`, source);
    }

    for (const part of withoutPartsOf(missingFrom(before, parts))) {
      note(`cijene.dev removed ${part}`, source);
    }
  }

  return [...sourcesByTitle].map(([title, sources]) => ({ title, sources }));
}

/** Chains shoppers would see by their code and without a logo; a chain with a name has a logo, which a web test checks. */
export function findUnknownChains(
  seen: Inventory,
  current: Inventory,
  names: Record<string, string>,
): IUpstreamChange[] {
  return Object.keys(current)
    .filter(
      (chain) => !Object.hasOwn(seen, chain) && !Object.hasOwn(names, chain),
    )
    .map((chain) => ({
      title: `New chain without a name and logo: ${chain}`,
      sources: [chain],
    }));
}
