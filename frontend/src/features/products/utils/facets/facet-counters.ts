import { compareHr } from "@/utils/format/strings";
import type {
  IFacetOption,
  IFacetQuery,
  IIndexedProduct,
  ILocationChains,
} from "@/features/products/utils/facets/facet-types";
import { matchesLocationOnly } from "@/features/products/utils/facets/facet-matchers";

type CountsByKey = Map<string, IFacetOption>;

// Pre-seeds every universe value at zero so unavailable options stay visible.
function seedOptions(universe: Iterable<[string, string]>): CountsByKey {
  const counts: CountsByKey = new Map();

  for (const [key, display] of universe) {
    if (!counts.has(key)) counts.set(key, { value: display, count: 0 });
  }

  return counts;
}

function increment(counts: CountsByKey, key: string, display: string): void {
  const entry = counts.get(key) ?? { value: display, count: 0 };
  entry.count += 1;

  counts.set(key, entry);
}

function toSortedOptions(counts: CountsByKey): IFacetOption[] {
  return [...counts.values()].sort((a, b) => compareHr(a.value, b.value));
}

export function countChains(
  query: IFacetQuery,
  universe: string[],
): IFacetOption[] {
  const counts = seedOptions(
    universe.map((code): [string, string] => [code, code]),
  );
  const { selectedLocationChains } = query;

  for (const product of query.indexed) {
    if (!matchesLocationOnly(query, product)) continue;

    for (const code of product.chainCodes) {
      if (selectedLocationChains && !selectedLocationChains.has(code)) continue;

      increment(counts, code, code);
    }
  }

  return toSortedOptions(counts);
}

// One stocked, allowed chain in the city is enough for the product to count once
function stocksInLocation(
  product: IIndexedProduct,
  location: ILocationChains,
  selectedChains: Set<string>,
): boolean {
  for (const code of product.chainCodes) {
    const chainAllowed = selectedChains.size === 0 || selectedChains.has(code);

    if (location.chains.has(code) && chainAllowed) return true;
  }

  return false;
}

export function countLocations(query: IFacetQuery): IFacetOption[] {
  const counts = seedOptions(
    query.locations.map((location): [string, string] => [
      location.name,
      location.name,
    ]),
  );
  const { selectedChains } = query;

  for (const location of query.locations) {
    for (const product of query.indexed) {
      if (stocksInLocation(product, location, selectedChains)) {
        increment(counts, location.name, location.name);
      }
    }
  }

  return toSortedOptions(counts);
}
