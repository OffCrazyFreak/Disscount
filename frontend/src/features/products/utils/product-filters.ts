import { canBeBarcodeLookup } from "@/lib/cijene-api/utils/can-be-barcode-lookup";
import type { SearchProductsParams } from "@/lib/cijene-api/schemas";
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
  keyOf: (value: string) => string = normalizeForSearch,
): string[] {
  if (selected.length === 0) return selected;

  const byNormalized = new Map(
    options.map((option) => [keyOf(option), option]),
  );

  return [
    ...new Set(
      selected.map((value) => {
        const trimmed = value.trim();
        return byNormalized.get(keyOf(trimmed)) ?? trimmed;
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
  foundElsewhere?: boolean;
  selectedChains: string[];
  selectedLocations: string[];
  isPriceDataPartial: boolean;
}

/** An empty page should mean those places price none, so this tests dropping only the location filter. */
export function hasMatchOutsideLocations(
  products: ProductResponse[],
  {
    selectedChains,
    selectedLocations,
    isPriceDataPartial,
    foundElsewhere,
  }: ISelectedFilters,
): boolean {
  // A city that failed to answer may price these products, so only a complete answer proves none do
  if (selectedLocations.length === 0 || isPriceDataPartial) return false;

  if (foundElsewhere) return true;
  return selectedChains.length === 0
    ? products.length > 0
    : products.some((product) => isSoldInChains(product, selectedChains));
}

export function chainScope(chains?: string[] | null) {
  if (!chains) return {};
  return {
    chains:
      chains.map(normalizeChainCode).filter(Boolean).sort().join(",") || "none",
  };
}

/** A barcode has one candidate. The existing card filters check its live prices even before indexing. */
export function priceScope(
  search: SearchProductsParams,
  chains?: string[] | null,
  cities?: string[],
) {
  if (
    canBeBarcodeLookup(search) ||
    !["price_asc", "price_desc", "unit_price"].includes(search.sort ?? "")
  )
    return {};
  const city = [
    ...new Set(cities?.map((name) => name.trim()).filter(Boolean)),
  ].sort();
  return { ...chainScope(chains), ...(city.length ? { city } : {}) };
}
