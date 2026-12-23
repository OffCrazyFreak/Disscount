import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { normalizeForSearch } from "@/utils/format/strings";

/** No diacritic stripping as in `normalizeForSearch`, which could collide two distinct codes. */
export function normalizeChainCode(code: string): string {
  return code.trim().toLowerCase();
}

/** Selected values may come from a hand-edited URL, with wrong casing or stray spaces. */
export function canonicalizeSelection(
  selected: string[],
  options: string[],
): string[] {
  if (selected.length === 0) return selected;

  const exact = new Set(options);
  const byNormalized = new Map(
    options.map((option) => [normalizeForSearch(option), option]),
  );

  return [
    ...new Set(
      selected.map((value) => {
        const trimmed = value.trim();
        // "Kraš" and "Kras" are two brands, so an option written the same way wins over a folded match.
        if (exact.has(trimmed)) return trimmed;

        return byNormalized.get(normalizeForSearch(trimmed)) ?? trimmed;
      }),
    ),
  ];
}

export function isSoldInChains(
  product: ProductResponse,
  chains: string[],
): boolean {
  const allowed = new Set(chains.map(normalizeChainCode));

  return product.chains.some((chainProduct) =>
    allowed.has(normalizeChainCode(chainProduct.chain)),
  );
}

interface ISelectedFilters {
  selectedChains: string[];
  selectedLocations: string[];
  isPriceDataPartial: boolean;
}

/** An empty page should mean those places price none, so this tests dropping only the location filter. */
export function hasMatchOutsideLocations(
  products: ProductResponse[],
  { selectedChains, selectedLocations, isPriceDataPartial }: ISelectedFilters,
): boolean {
  // A city that failed to answer may price these products, so only a complete answer proves none do
  if (selectedLocations.length === 0 || isPriceDataPartial) return false;

  return selectedChains.length === 0
    ? products.length > 0
    : products.some((product) => isSoldInChains(product, selectedChains));
}
