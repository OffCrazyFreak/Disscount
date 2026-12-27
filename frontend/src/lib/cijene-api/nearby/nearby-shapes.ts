import type { DirectoryStoreDto } from "@/lib/api/schemas";
import type { ProductResponse, StorePrice } from "@/lib/cijene-api/schemas";
import type { INearbyPrice } from "@/lib/offline/prices/lookup/find-prices";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";

export function shelfCents({ priceCents, specialCents }: INearbyPrice): number {
  return Math.min(priceCents, specialCents ?? priceCents);
}

function byChain(prices: INearbyPrice[]): Map<string, INearbyPrice[]> {
  const chains = new Map<string, INearbyPrice[]>();

  for (const price of prices) {
    const inChain = chains.get(price.chain);
    if (inChain) inChain.push(price);
    else chains.set(price.chain, [price]);
  }

  return chains;
}

// Kept beside the objects, since a saved copy of one would read as covering every store.
const fromPhone = new WeakSet<ProductResponse>();

export function isFromPhone(product: ProductResponse): boolean {
  return fromPhone.has(product);
}

/** The product as online, but with each chain's prices from the nearby stores alone. */
export function toNearbyProduct(
  ean: string,
  { product, prices }: INearbyProduct,
  saved: ProductResponse | undefined,
): ProductResponse {
  const shaped: ProductResponse = {
    ean,
    name: product.name,
    brand: product.brand ?? "",
    quantity: product.amount,
    unit: product.unit,
    ...(product.key !== ean && { canonical_ean: product.key }),
    // The files do not name the aisle, so a list keeps the one it knew.
    aisle_id: saved?.aisle_id ?? null,
    chains: [...byChain(prices)].map(([chain, inChain]) => {
      const cents = inChain.map(shelfCents);
      const known = saved?.chains.find((entry) => entry.chain === chain);
      const sum = cents.reduce((total, price) => total + price, 0);

      return {
        chain,
        code: known?.code ?? product.key,
        name: known?.name ?? product.name,
        brand: known?.brand ?? product.brand,
        category: known?.category ?? null,
        unit: known?.unit ?? product.unit,
        quantity: known?.quantity ?? product.amount,
        min_price: Math.min(...cents) / 100,
        max_price: Math.max(...cents) / 100,
        avg_price: Math.round(sum / cents.length) / 100,
        price_date: inChain[0].date,
      };
    }),
  };
  fromPhone.add(shaped);

  return shaped;
}

export function toNearbyStorePrices(
  ean: string,
  { prices }: INearbyProduct,
  stores: DirectoryStoreDto[],
): StorePrice[] {
  const directory = new Map(
    stores.map((store) => [`${store.chain} ${store.code}`, store]),
  );

  return prices.flatMap((price) => {
    const store = directory.get(`${price.chain} ${price.store}`);
    // Without its address a price says nothing about where to go.
    if (!store) return [];

    const { chain: _chain, locationSource: _source, ...place } = store;

    return [
      {
        chain: price.chain,
        ean,
        price_date: price.date,
        regular_price: price.priceCents / 100,
        special_price: price.specialCents && price.specialCents / 100,
        unit_price: null,
        best_price_30: null,
        anchor_price: null,
        store: { chain_id: 0, ...place },
      },
    ];
  });
}
