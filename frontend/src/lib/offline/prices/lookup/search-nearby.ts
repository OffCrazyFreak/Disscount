import {
  findPrices,
  hasBit,
  type IChainRows,
  type INearbyPrice,
} from "@/lib/offline/prices/lookup/find-prices";
import {
  findHeld,
  type INearbyProduct,
  pricesOf,
} from "@/lib/offline/prices/lookup/find-nearby";
import { byName, type NameIndex } from "@/lib/offline/prices/lookup/name-index";
import { readPriceFile } from "@/lib/offline/prices/files/price-files-store";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { brandKey } from "@/utils/format/brand-key";
import { compareHr } from "@/utils/format/strings";

/** What the search page filters by, applied before any cut so no match is lost to one. */
export interface ISearchFilter {
  brands: string[];
  /** Null without a chain filter */
  chains: string[] | null;
  /** The stores of the picked places, as "chain code"; null without a place filter */
  stores: string[] | null;
  sort: ProductSort;
}

const PRICED_MATCHES = 500;
export const SHOWN_MATCHES = 100;

// The products of a chain that at least one of the wanted stores sells.
function addSold(
  sold: Set<number>,
  { chain, stores, ids, sold: rows }: IChainRows,
  wanted: Set<string> | null,
) {
  const slots = stores.flatMap((store, slot) =>
    !wanted || wanted.has(`${chain} ${store}`) ? [slot] : [],
  );
  const rowBytes = (stores.length + 7) >> 3;

  ids.forEach((id, n) => {
    const row = rows.subarray(n * rowBytes, (n + 1) * rowBytes);

    if (slots.some((slot) => hasBit(row, slot))) sold.add(id);
  });
}

async function soldNearby(
  files: string[],
  chains: string[] | null,
  stores: Set<string> | null,
): Promise<Set<number> | null> {
  const sold = new Set<number>();

  for (const name of files) {
    const content = await readPriceFile(name);
    if (!content) return null;

    findPrices(content, new Set(), (rows) => {
      if (!chains || chains.includes(rows.chain)) addSold(sold, rows, stores);
    });
  }

  return sold;
}

function bestSold(
  names: NameIndex[],
  words: string[],
  sold: Set<number>,
  brands: string[],
) {
  const wanted = new Set(brands.map(brandKey));
  const matches = names
    .flatMap((file) => file.search(words, (id) => sold.has(id)))
    .sort(byName);
  const best = new Map<number, { exact: number; product: INearbyProduct }>();

  for (const match of matches) {
    if (best.size === PRICED_MATCHES) break;
    if (best.has(match.id)) continue;

    const product = match.names.read(match.line)!;
    if (wanted.size > 0 && !wanted.has(brandKey(product.brand ?? ""))) continue;

    best.set(match.id, {
      exact: match.exact,
      product: { askedKey: product.key, product, prices: [] },
    });
  }

  return best;
}

function cheapest({ prices }: INearbyProduct): number {
  return Math.min(
    ...prices.map((price) => price.specialCents ?? price.priceCents),
  );
}

interface IRanked {
  exact: number;
  found: INearbyProduct;
}

// Sorted before the cut, so the cheapest match is never dropped for a closer name.
function orderFor(sort: ProductSort): (a: IRanked, b: IRanked) => number {
  if (sort === "price_asc") {
    return (a, b) => cheapest(a.found) - cheapest(b.found);
  }
  if (sort === "price_desc") {
    return (a, b) => cheapest(b.found) - cheapest(a.found);
  }
  if (sort === "name") {
    return (a, b) => compareHr(a.found.product.name, b.found.product.name);
  }

  return (a, b) =>
    b.exact - a.exact || b.found.prices.length - a.found.prices.length;
}

function isKept(
  { chain, store }: INearbyPrice,
  chains: string[] | null,
  stores: Set<string> | null,
): boolean {
  return (
    (!chains || chains.includes(chain)) &&
    (!stores || stores.has(`${chain} ${store}`))
  );
}

/** The kept products holding every word that a kept store sells, the closest names and widest sold first. */
export function searchNearby(
  words: string[],
  { brands, chains, stores, sort }: ISearchFilter,
): Promise<INearbyProduct[]> {
  const inPlaces = stores && new Set(stores);

  return findHeld(async (held, names) => {
    const sold = await soldNearby(held.prices, chains, inPlaces);
    if (!sold) return null;

    const best = bestSold(names, words, sold, brands);
    const priced = await pricesOf(held.prices, new Set(best.keys()));
    if (!priced) return null;

    return [...best]
      .map(([id, { exact, product }]) => {
        const prices = (priced.get(id) ?? []).filter((price) =>
          isKept(price, chains, inPlaces),
        );

        return { exact, found: { ...product, prices } };
      })
      .filter(({ found }) => found.prices.length > 0)
      .sort(orderFor(sort))
      .slice(0, SHOWN_MATCHES)
      .map(({ found }) => found);
  });
}
