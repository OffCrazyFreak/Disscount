import { z } from "zod";

import { priceProductSchema, productsSchema } from "@/lib/api/schemas";
import type { IKeptAddress } from "@/lib/cijene-api/price-api/kept-address";
import { toHostedProduct } from "@/lib/cijene-api/price-api/price-shapes";
import {
  askPriceApi,
  converted,
  HAS_PRICE_API,
  pausePriceApi,
  readPrices,
} from "@/lib/cijene-api/price-api/read-prices";
import {
  type GetProductParams,
  getProductParamsSchema,
  type ProductResponse,
  productResponseSchema,
} from "@/lib/cijene-api/schemas";
import { buildQueryString } from "@/utils/format/generic";
import { decodeProductId } from "@/utils/links/product-id";

// The backend's MAX_LIST_KEYS.
const MAX_PER_REQUEST = 100;

interface IWaitingLookup {
  ean: string;
  resolve: (product: ProductResponse | Promise<ProductResponse>) => void;
  reject: (error: unknown) => void;
}

const waitingByAddress = new Map<string, IWaitingLookup[]>();

const foundProductsSchema = z.array(
  z.tuple([z.string(), productResponseSchema.nullable()]),
);

async function lookUpAlone(
  { ean, chains }: GetProductParams,
  address: IKeptAddress,
): Promise<ProductResponse> {
  return readPrices(productResponseSchema, {
    priceApi: {
      path: `/v1/products/${encodeURIComponent(decodeProductId(ean))}?${buildQueryString({ chains, ...address })}`,
      toOurForm: converted(priceProductSchema, toHostedProduct),
    },
    ourRoute: {
      path: `/api/cijene/products/${ean}?${buildQueryString({ chains, v: address.v })}`,
    },
  });
}

async function answerTogether(
  lookups: IWaitingLookup[],
  address: IKeptAddress,
) {
  const keys = lookups.map(({ ean }) => decodeProductId(ean)).join(",");

  try {
    const read = await askPriceApi(foundProductsSchema, {
      path: `/v1/products?${buildQueryString({ keys, ...address })}`,
      toOurForm: converted(productsSchema, ({ items }) =>
        items.map(({ askedKey, product }) => [
          askedKey,
          product && toHostedProduct(product),
        ]),
      ),
    });
    const products = new Map("answer" in read ? read.answer : []);

    // Each product alone would otherwise wait out a hanging address once more.
    if ("isUnreachable" in read && read.isUnreachable) pausePriceApi();

    for (const { ean, resolve } of lookups) {
      // An unknown product asks alone, so it fails with the 404 the screens know.
      resolve(
        products.get(decodeProductId(ean)) ?? lookUpAlone({ ean }, address),
      );
    }
  } catch (error) {
    for (const { reject } of lookups) reject(error);
  }
}

function answerWaiting(addressKey: string, address: IKeptAddress) {
  const lookups = waitingByAddress.get(addressKey) ?? [];
  waitingByAddress.delete(addressKey);

  // A single product keeps its own address, whose answer Cloudflare already holds for other visitors.
  if (lookups.length === 1) {
    lookups[0].resolve(lookUpAlone(lookups[0], address));
    return;
  }

  for (let start = 0; start < lookups.length; start += MAX_PER_REQUEST) {
    void answerTogether(lookups.slice(start, start + MAX_PER_REQUEST), address);
  }
}

/** Lookups made at the same moment, as a list makes them, share one request. The ean may come still encoded. */
export async function getProductByEan(
  params: GetProductParams,
  address: IKeptAddress = {},
): Promise<ProductResponse> {
  const lookup = getProductParamsSchema.parse(params);
  // Keys travel comma-separated, and a chain's own code may hold a comma.
  const canShare = !lookup.chains && !decodeProductId(lookup.ean).includes(",");

  if (!HAS_PRICE_API || !canShare) return lookUpAlone(lookup, address);

  const addressKey = JSON.stringify(address);

  return new Promise((resolve, reject) => {
    const waiting = { ean: lookup.ean, resolve, reject };
    const others = waitingByAddress.get(addressKey);

    if (others) {
      others.push(waiting);
      return;
    }

    waitingByAddress.set(addressKey, [waiting]);
    setTimeout(() => answerWaiting(addressKey, address));
  });
}
