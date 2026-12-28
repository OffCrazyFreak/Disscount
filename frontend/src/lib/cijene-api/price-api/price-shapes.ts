import type {
  Money,
  Offers,
  PriceProduct,
  PriceRanges,
  SearchHit,
  StoresByPrice,
} from "@/lib/api/schemas";
import type { storePlaces } from "@/lib/cijene-api/price-api/store-places";
import type {
  LocationPricesResponse,
  ProductResponse,
  StorePricesResponse,
  UpstreamProductResponse,
  UpstreamStorePricesResponse,
} from "@/lib/cijene-api/schemas";
import { toProductResponse, toShownPrice } from "@/lib/cijene-api/schemas";

// cijene.dev sends prices as decimal text, which the browser's schemas expect.
function priceText(money: Money): string {
  return (money.amountCents / 100).toFixed(2);
}

/** Our offers in the /v1/prices shape the browser validates, so the switch changes nothing it sees. */
export function toHostedStorePrices(
  offers: Offers,
): UpstreamStorePricesResponse {
  return {
    store_prices: offers.items.map((offer) => {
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
          // Only the store list has phones, and no screen reads one from a price.
          phone: null,
        },
      };
    }),
  };
}

/** One row per store in the same shape; a store the list does not have is left out, as its place is unknown. */
export function toStorePrices(
  { productKey, prices }: StoresByPrice,
  placeOf: ReturnType<typeof storePlaces>,
): StorePricesResponse {
  return {
    store_prices: prices.flatMap((price) => {
      const row = {
        chain: price.chain,
        ean: productKey,
        price_date: price.priceDate,
        regular_price: toShownPrice(price.regularPrice.amountCents),
        special_price:
          price.specialPrice && toShownPrice(price.specialPrice.amountCents),
        unit_price: null,
        best_price_30: null,
        anchor_price: null,
      };

      return price.stores.flatMap((code) => {
        const store = placeOf(price.chain, code);

        // No screen reads a phone from a price, and saved copies stay smaller without it.
        return store ? [{ ...row, store: { ...store, phone: null } }] : [];
      });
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

/** The same product with its prices as numbers, the way screens and saved data have it. */
export function toShownProduct(
  product: PriceProduct | SearchHit,
): ProductResponse {
  return toProductResponse(toHostedProduct(product));
}

/** Each product's lowest and highest price in the chosen towns, by its key. */
export function toLocationPrices({
  items,
}: PriceRanges): LocationPricesResponse {
  return {
    prices: Object.fromEntries(
      items.map(({ productKey, minPrice, maxPrice }) => [
        productKey,
        { min: minPrice.amountCents / 100, max: maxPrice.amountCents / 100 },
      ]),
    ),
    partial: false,
  };
}
