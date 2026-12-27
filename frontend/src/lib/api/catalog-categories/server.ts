import "server-only";
import { cache } from "react";

import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { createExpiringKeySet } from "@/lib/expiring-key-set";
import {
  categoriesSchema,
  categoryProductsSchema,
  productTaxonomySchema,
  type CategoryAisle,
  type ProductTaxonomy,
} from "@/lib/api/types";
import {
  productResponseSchema,
  type ProductResponse,
} from "@/lib/cijene-api/schemas";
import { toHostedProduct } from "@/lib/cijene-api/price-api/price-shapes";

// Listings carry prices and counts bound the pages, so both catch up with a day's import within minutes.
const CATALOG_REVALIDATE_SECONDS = 10 * 60;

const CATALOG_TIMEOUT_MS = 10_000;

/** For lookups a page can do without, so a hung backend never holds the page. */
export const OPTIONAL_LOOKUP_TIMEOUT_MS = 2_500;

export const CATEGORY_PAGE_SIZE = 24;

interface ICatalogFetchOptions {
  revalidate?: number;
  timeoutMs?: number;
  /** Next keys its fetch cache on headers but not on revalidate, so a second lifetime needs its own key. */
  cacheVariant?: string;
  /** Overrides timeoutMs, so several requests can share one deadline. */
  signal?: AbortSignal;
}

function catalogFetch(
  path: string,
  {
    revalidate = CATALOG_REVALIDATE_SECONDS,
    timeoutMs = CATALOG_TIMEOUT_MS,
    cacheVariant,
    signal = AbortSignal.timeout(timeoutMs),
  }: ICatalogFetchOptions = {},
): Promise<Response> {
  return fetch(`${BACKEND_ORIGIN}${path}`, {
    next: { revalidate },
    signal,
    ...(cacheVariant && { headers: { "X-Cache-Variant": cacheVariant } }),
  });
}

// Empty means no import has filled the catalogue yet, which the next import fixes within minutes, not the hour.
const EMPTY_CATALOG_REVALIDATE_SECONDS = 2 * 60;

/** Asks again under a short cache when the cached answer is empty, so hubs fill soon after the first import. */
async function catalogFetchUnlessEmpty<T>(
  path: string,
  options: ICatalogFetchOptions,
  read: (response: Response) => Promise<T>,
  isEmpty: (data: T) => boolean,
): Promise<T> {
  // One deadline for both requests, so a recheck never doubles the caller's time budget.
  const signal = AbortSignal.timeout(options.timeoutMs ?? CATALOG_TIMEOUT_MS);

  const data = await read(await catalogFetch(path, { ...options, signal }));
  if (!isEmpty(data)) return data;

  return read(
    await catalogFetch(path, {
      ...options,
      signal,
      revalidate: EMPTY_CATALOG_REVALIDATE_SECONDS,
      cacheVariant: "empty-recheck",
    }),
  );
}

/** Throws on any failure, so the page answers 500, which crawlers retry, rather than an empty hub. */
export const getCategories = cache(
  async (timeoutMs = CATALOG_TIMEOUT_MS): Promise<CategoryAisle[]> =>
    catalogFetchUnlessEmpty(
      "/v1/categories",
      { timeoutMs },
      async (response) => {
        if (!response.ok) {
          throw new Error(`Categories answered ${response.status}`);
        }

        return categoriesSchema.parse(await response.json()).aisles;
      },
      (aisles) => aisles.every((aisle) => aisle.products === 0),
    ),
);

export interface ICategoryListing {
  products: ProductResponse[];
  total: number;
}

/** One-based page, as in the URL; a type narrows the aisle. Null for an aisle or type the backend does not know. */
export const getCategoryProducts = cache(
  async (
    aisleId: string,
    typeId: string | null,
    page: number,
    timeoutMs = CATALOG_TIMEOUT_MS,
    size = CATEGORY_PAGE_SIZE,
  ): Promise<ICategoryListing | null> => {
    const query = new URLSearchParams({
      page: String(page - 1),
      size: String(size),
      ...(typeId && { type: typeId }),
    });

    return catalogFetchUnlessEmpty(
      `/v1/categories/${encodeURIComponent(aisleId)}/products?${query}`,
      { timeoutMs },
      async (response) => {
        if (response.status === 404) return null;
        if (!response.ok) {
          throw new Error(
            `Category ${aisleId}/${typeId} answered ${response.status}`,
          );
        }

        const listing = categoryProductsSchema.parse(await response.json());

        return {
          products: listing.items.map((hit) =>
            productResponseSchema.parse(toHostedProduct(hit)),
          ),
          total: listing.total,
        };
      },
      (listing) => listing?.total === 0,
    );
  },
);

// The backend runs 3 first-page listings at once, so a page asking for many takes 2 and leaves 1 for a visitor.
const LISTINGS_AT_ONCE = 2;

/** Each aisle's first page in order, null where it failed or ran past the one deadline all the batches share. */
export async function getAisleFirstPages(
  aisleIds: string[],
  timeoutMs = CATALOG_TIMEOUT_MS,
  size = CATEGORY_PAGE_SIZE,
): Promise<(ICategoryListing | null)[]> {
  const deadline = Date.now() + timeoutMs;
  const listings: (ICategoryListing | null)[] = [];

  for (let start = 0; start < aisleIds.length; start += LISTINGS_AT_ONCE) {
    const batch = aisleIds.slice(start, start + LISTINGS_AT_ONCE);
    const left = deadline - Date.now();

    if (left <= 0) {
      listings.push(...batch.map(() => null));
      continue;
    }

    listings.push(
      ...(await Promise.all(
        batch.map((id) =>
          getCategoryProducts(id, null, 1, left, size).catch(() => null),
        ),
      )),
    );
  }

  return listings;
}

// Crawlers ask for many products we never classified, so a 404 is remembered instead of asked again.
const unclassifiedProducts = createExpiringKeySet(10 * 60 * 1000, 10_000);

/** Null when no sure label placed the product or the backend failed: a breadcrumb never fails a product page. */
export const getProductTaxonomy = cache(
  async (key: string): Promise<ProductTaxonomy | null> => {
    if (unclassifiedProducts.has(key)) return null;

    try {
      const response = await catalogFetch(
        `/v1/products/${encodeURIComponent(key)}/category`,
        { timeoutMs: OPTIONAL_LOOKUP_TIMEOUT_MS },
      );

      if (response.status === 404) {
        unclassifiedProducts.add(key);
        return null;
      }

      if (!response.ok) {
        throw new Error(`Category of ${key} answered ${response.status}`);
      }

      return productTaxonomySchema.parse(await response.json());
    } catch (error) {
      console.warn("[catalog] product category lookup failed", error);

      return null;
    }
  },
);
