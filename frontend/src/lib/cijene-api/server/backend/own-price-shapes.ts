import type { Money, Offers, PriceProduct, SearchHit } from "@/lib/api/schemas";
import type {
  UpstreamProductResponse,
  UpstreamStorePricesResponse,
} from "@/lib/cijene-api/schemas";

/** What offers lack: the store's phone, and a postal code where the price file had none (docs/PRICE-WORKER.md). */
export interface IStoreAttributes {
  phone: string | null;
  zipcode: string | null;
}

export type StoreAttributes = Map<string, IStoreAttributes>;

const NO_ATTRIBUTES: IStoreAttributes = {
  phone: null,
  zipcode: null,
};

// cijene.dev sends prices as decimal text, which the browser's schemas expect.
function priceText(money: Money): string {
  return (money.amountCents / 100).toFixed(2);
}

/** Our offers in the /v1/prices shape the browser validates, so the switch changes nothing it sees. */
export function toHostedStorePrices(
  offers: Offers,
  attributes: StoreAttributes,
): UpstreamStorePricesResponse {
  return {
    store_prices: offers.items.map((offer) => {
      const extra =
        attributes.get(`${offer.chain}:${offer.store.code}`) ?? NO_ATTRIBUTES;

      // The distance stays out: the store prices shape has no field for it, and the browser measures its own.
      const { distanceKm: _distanceKm, ...store } = offer.store;

      return {
        chain: offer.chain,
        ean: offer.productKey,
        price_date: offer.priceDate,
        regular_price: priceText(offer.regularPrice),
        special_price: offer.specialPrice && priceText(offer.specialPrice),
        unit_price: null,
        best_price_30: null,
        anchor_price: null,
        store: {
          // cijene.dev's own chain id, which no screen reads but installed apps on older code still require.
          chain_id: 0,
          ...store,
          zipcode: store.zipcode ?? extra.zipcode,
          phone: extra.phone,
        },
      };
    }),
  };
}

/** Our product in the /v1/products/{ean} shape; quantity and unit stay empty until our catalogue has them. */
export function toHostedProduct(
  product: PriceProduct | SearchHit,
): UpstreamProductResponse {
  return {
    ean: product.key,
    // cijene.dev answers an empty string when no chain names one.
    name: product.name ?? "",
    brand: product.brand ?? "",
    quantity: product.quantity,
    unit: product.unit,
    // A search hit is always under its main key, so only a product lookup can name another.
    ...("canonicalKey" in product &&
      product.canonicalKey !== product.key && {
        canonical_ean: product.canonicalKey,
      }),
    aisle_id: product.aisleId,
    chains: product.chains.map((chain) => ({
      chain: chain.chain,
      code: chain.code,
      name: chain.name ?? "",
      brand: chain.brand,
      category: chain.category,
      unit: chain.unit,
      quantity: chain.quantity,
      min_price: priceText(chain.minPrice),
      max_price: priceText(chain.maxPrice),
      avg_price: priceText(chain.avgPrice),
      price_date: chain.priceDate,
    })),
  };
}
