import {
  visitPrices,
  type INearbyPrice,
} from "@/lib/offline/prices/lookup/find-prices";
import {
  findHeld,
  type INearbyProduct,
  pricesOf,
} from "@/lib/offline/prices/lookup/find-nearby";
import {
  byName,
  type INamedProduct,
  type NameIndex,
} from "@/lib/offline/prices/lookup/name-index";
import { readPriceFile } from "@/lib/offline/prices/files/price-files-store";
import { shelfCents } from "@/lib/cijene-api/nearby/nearby-shapes";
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

export const SHOWN_MATCHES = 100;

interface IRanked {
  exact: number;
  product: INamedProduct;
  cheapest: number;
  stores: number;
  chains: Set<string>;
}

function candidates(names: NameIndex[], words: string[], brands: string[]) {
  const wanted = new Set(brands.map(brandKey));
  const matches = names
    .flatMap((file) => file.search(words, () => true))
    .sort(byName);
  const items = new Map<number, IRanked>();

  for (const match of matches) {
    if (items.has(match.id)) continue;
    const product = match.names.read(match.line)!;
    if (wanted.size && !wanted.has(brandKey(product.brand ?? ""))) continue;

    items.set(match.id, {
      exact: match.exact,
      product,
      cheapest: Infinity,
      stores: 0,
      chains: new Set(),
    });
  }
  return items;
}

function unitOf({ product }: IRanked) {
  const amount = Number(product.amount);
  return Number.isFinite(amount) && amount > 0 ? product.unit : null;
}

function unitOrder(items: IRanked[]) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const unit = unitOf(item);
    if (unit) counts.set(unit, (counts.get(unit) ?? 0) + 1);
  }

  return function compare(a: IRanked, b: IRanked) {
    const left = unitOf(a);
    const right = unitOf(b);
    if (!left || !right)
      return (
        Number(Boolean(right)) - Number(Boolean(left)) ||
        a.cheapest - b.cheapest
      );
    if (left !== right)
      return counts.get(right)! - counts.get(left)! || compareHr(left, right);

    return (
      Math.round(a.cheapest / Number(a.product.amount)) -
        Math.round(b.cheapest / Number(b.product.amount)) ||
      a.cheapest - b.cheapest
    );
  };
}

function orderFor(
  sort: ProductSort,
  items: IRanked[],
): (a: IRanked, b: IRanked) => number {
  if (sort === "unit_price") {
    const compare = unitOrder(items);
    return (a, b) =>
      b.exact - a.exact ||
      compare(a, b) ||
      b.chains.size - a.chains.size ||
      a.product.key.localeCompare(b.product.key);
  }
  if (sort === "price_asc") return (a, b) => a.cheapest - b.cheapest;
  if (sort === "price_desc") return (a, b) => b.cheapest - a.cheapest;
  if (sort === "name")
    return (a, b) => compareHr(a.product.name, b.product.name);
  return (a, b) => b.exact - a.exact || b.stores - a.stores;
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
    const items = candidates(names, words, brands);
    if (!items.size) return [];
    const wanted = new Set(items.keys());

    // Keep only the lowest price and store count until we know which products to show.
    for (const name of held.prices) {
      const content = await readPriceFile(name);
      if (!content) return null;
      visitPrices(content, wanted, (price) => {
        if (!isKept(price, chains, inPlaces)) return;

        const item = items.get(price.productId)!;
        item.cheapest = Math.min(item.cheapest, shelfCents(price));
        item.stores++;
        item.chains.add(price.chain);
      });
    }

    const sold = [...items.values()].filter((item) => item.stores);
    const shown = sold.sort(orderFor(sort, sold)).slice(0, SHOWN_MATCHES);
    if (!shown.length) return [];

    const priced = await pricesOf(
      held.prices,
      new Set(shown.map(({ product }) => product.id)),
    );
    if (!priced) return null;

    return shown
      .map(({ product }) => ({
        askedKey: product.key,
        product,
        prices: (priced.get(product.id) ?? []).filter((price) =>
          isKept(price, chains, inPlaces),
        ),
      }))
      .filter(({ prices }) => prices.length > 0);
  });
}
