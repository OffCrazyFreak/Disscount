import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { gs1CheckDigit } from "@/utils/barcode/check-digits";
import { isRestrictedCirculation } from "@/utils/links/product-id";
import { getChainLabel } from "@/utils/format/labels";
import {
  getMaxPrice,
  getMinPrice,
  getNewestPriceDate,
} from "@/utils/price/product-price-utils";

const GTIN_SHAPE = /^(?:\d{8}|\d{12,14})$/;

// A valid check digit alone does not make an in-store code a public GTIN.
function isPublicGtin(ean: string): boolean {
  if (!GTIN_SHAPE.test(ean)) return false;
  if (isRestrictedCirculation(ean)) return false;

  return gs1CheckDigit(ean.slice(0, -1)) === Number(ean.slice(-1));
}

/** Each chain's lowest price, the "Najniža" its row on the page shows. */
function chainOffers(product: ProductResponse) {
  return product.chains.map((chain) => ({
    "@type": "Offer",
    price: chain.min_price.toFixed(2),
    priceCurrency: "EUR",
    seller: { "@type": "Organization", name: getChainLabel(chain.chain) },
  }));
}

interface IProductJsonLdInput {
  product: ProductResponse;
  url: string;
  image: string | null;
}

/** AggregateOffer because we sell nothing; the numbers match the page, as Google requires. */
export function productJsonLd({ product, url, image }: IProductJsonLdInput) {
  const mainKey = product.canonical_ean ?? product.ean;
  const lowPrice = getMinPrice(product);
  const highPrice = getMaxPrice(product);
  const priceDate = getNewestPriceDate(product);
  const offers = chainOffers(product);

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name || product.ean,
    url,
    // Google wants relevant images, so a product with no confirmed photo says nothing, not our logo.
    ...(image && { image }),
    // cijene also keys products by "chain:code" and by in-store codes, neither a GTIN.
    ...(isPublicGtin(mainKey) && { gtin: mainKey }),
    // Bing reads this as the page's freshness; Google ignores it on a Product.
    ...(priceDate && { dateModified: priceDate }),
    ...(product.brand && {
      brand: { "@type": "Brand", name: product.brand },
    }),
    ...(lowPrice !== null && {
      offers: {
        "@type": "AggregateOffer",
        priceCurrency: "EUR",
        lowPrice: lowPrice.toFixed(2),
        highPrice: (highPrice ?? lowPrice).toFixed(2),
        offerCount: offers.length,
        offers,
      },
    }),
  };
}
