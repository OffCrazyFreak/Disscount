import { findPrices } from "@/lib/offline/prices/lookup/find-prices";
import {
  findHeld,
  type INearbyProduct,
  pricesOf,
} from "@/lib/offline/prices/lookup/find-nearby";
import { byName, type NameIndex } from "@/lib/offline/prices/lookup/name-index";
import { readPriceFile } from "@/lib/offline/prices/files/price-files-store";
import { brandKey } from "@/utils/format/brand-key";

/** What the search page filters by, applied before any cut so no match is lost to one. */
export interface ISearchFilter {
  brands: string[];
  /** Null without a chain filter */
  chains: string[] | null;
  /** The stores of the picked places, as "chain code"; null without a place filter */
  stores: string[] | null;
}

const PRICED_MATCHES = 500;
export const SHOWN_MATCHES = 100;

async function soldNearby(
  files: string[],
  chains: string[] | null,
): Promise<Set<number> | null> {
  const sold = new Set<number>();

  for (const name of files) {
    const content = await readPriceFile(name);
    if (!content) return null;

    findPrices(content, new Set(), (chain, ids) => {
      if (chains && !chains.includes(chain)) return;

      for (const id of ids) sold.add(id);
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

    const product = match.product();
    if (wanted.size > 0 && !wanted.has(brandKey(product.brand ?? ""))) continue;

    best.set(match.id, {
      exact: match.exact,
      product: { askedKey: product.key, product, prices: [] },
    });
  }

  return best;
}

/** The kept products holding every word that a kept store sells, the closest names and widest sold first. */
export function searchNearby(
  words: string[],
  { brands, chains, stores }: ISearchFilter,
): Promise<INearbyProduct[]> {
  const inPlaces = stores && new Set(stores);

  return findHeld(async (held, names) => {
    const sold = await soldNearby(held.prices, chains);
    if (!sold) return null;

    const best = bestSold(names, words, sold, brands);
    const priced = await pricesOf(held.prices, new Set(best.keys()));
    if (!priced) return null;

    return [...best]
      .map(([id, { exact, product }]) => {
        const prices = (priced.get(id) ?? []).filter(
          ({ chain, store }) =>
            (!chains || chains.includes(chain)) &&
            (!inPlaces || inPlaces.has(`${chain} ${store}`)),
        );

        return { exact, found: { ...product, prices } };
      })
      .filter(({ found }) => found.prices.length > 0)
      .sort(
        (a, b) =>
          b.exact - a.exact || b.found.prices.length - a.found.prices.length,
      )
      .slice(0, SHOWN_MATCHES)
      .map(({ found }) => found);
  });
}
