import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { createExpiringKeySet } from "@/lib/expiring-key-set";
import { CijeneApiError } from "@/lib/cijene-api/errors";
import {
  productResponseSchema,
  upstreamProductResponseSchema,
  type ProductResponse,
  type UpstreamProductResponse,
} from "@/lib/cijene-api/schemas";
import {
  SERVER_LOOKUP_REVALIDATE_SECONDS,
  type FetchedLookup,
} from "@/lib/cijene-api/server/server-lookup-cache";
import { fetchOwnProduct } from "@/lib/cijene-api/server/own-prices";

type ServerLookup<TProduct> =
  | { status: "found"; product: TProduct; fetchedAt: number }
  | { status: "missing" }
  | { status: "unavailable" };

export type ServerProductResult = ServerLookup<ProductResponse>;

// A miss may be a product upstream adds soon, so it is trusted for minutes rather than the hour a find is.
const missingProducts = createExpiringKeySet(10 * 60 * 1000, 10_000);

/** Thrown with its answer, so a product that returns to a store is not called unavailable for an hour. */
class ProductNotOfferedError extends Error {
  constructor(readonly product: UpstreamProductResponse) {
    super("No store offers this product now");
  }
}

// A 404, an outage, a bad shape or a product no store offers throws, and a rejected lookup is never stored.
const lookUpCachedProduct = unstable_cache(
  async (ean: string): Promise<FetchedLookup<UpstreamProductResponse>> => {
    const response = await fetchOwnProduct(ean);

    // The wire shape keeps prices as text, so the cache stores plain JSON and barcode search can reuse it.
    const data = upstreamProductResponseSchema.parse(response.data);

    if (data.chains.length === 0) throw new ProductNotOfferedError(data);

    return { data, fetchedAt: Date.now() };
  },
  ["cijene-server-product"],
  { revalidate: SERVER_LOOKUP_REVALIDATE_SECONDS },
);

/** An outage is kept apart from a 404, so a blip never turns a real product into a not-found page. */
export const getServerProductData = cache(
  async (ean: string): Promise<ServerLookup<UpstreamProductResponse>> => {
    if (missingProducts.has(ean)) return { status: "missing" };

    try {
      const { data, fetchedAt } = await lookUpCachedProduct(ean);

      return { status: "found", product: data, fetchedAt };
    } catch (error) {
      if (error instanceof ProductNotOfferedError) {
        return {
          status: "found",
          product: error.product,
          fetchedAt: Date.now(),
        };
      }

      if (error instanceof CijeneApiError && error.status === 404) {
        missingProducts.add(ean);
        return { status: "missing" };
      }

      return { status: "unavailable" };
    }
  },
);

export const getServerProduct = cache(
  async (ean: string): Promise<ServerProductResult> => {
    const result = await getServerProductData(ean);
    if (result.status !== "found") return result;

    const parsed = productResponseSchema.safeParse(result.product);

    return parsed.success
      ? { status: "found", product: parsed.data, fetchedAt: result.fetchedAt }
      : { status: "unavailable" };
  },
);
