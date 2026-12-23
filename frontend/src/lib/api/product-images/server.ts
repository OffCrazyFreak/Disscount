import "server-only";
import { cache } from "react";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import {
  listedEansResponseSchema,
  productImagesResponseSchema,
  type ProductImagesResponse,
} from "@/lib/api/types";
import type { FetchedLookup } from "@/lib/cijene-api/server/server-lookup-cache";

// A slow backend must not hold back the product page just for its share image.
const PHOTO_TIMEOUT_MS = 3_000;
const LISTED_EANS_TIMEOUT_MS = 15_000;

/** A user's unconfirmed upload must not represent the product outside our own gallery, where it carries a badge. */
export const getVerifiedProductImages = cache(
  async (ean: string): Promise<FetchedLookup<ProductImagesResponse> | null> => {
    try {
      const response = await fetch(
        `${BACKEND_ORIGIN}/api/products/${encodeURIComponent(ean)}/images`,
        { cache: "no-store", signal: AbortSignal.timeout(PHOTO_TIMEOUT_MS) },
      );
      if (!response.ok) return null;

      const data = productImagesResponseSchema.parse(await response.json());
      return data.images[0]?.status === "VERIFIED"
        ? { data, fetchedAt: Date.now() }
        : null;
    } catch {
      return null;
    }
  },
);

export async function getVerifiedMainPhotoUrl(
  ean: string,
): Promise<string | null> {
  const images = await getVerifiedProductImages(ean);

  return images?.data.images[0]?.fullUrl ?? null;
}

// Next caches no answer over 2 MB and this one is about 8, so without a copy here every sitemap file would load it.
const LISTED_EANS_KEPT_MS = 10 * 60 * 1000;

let listed: { eans: string[]; at: number } | null = null;
let pending: Promise<string[]> | null = null;

export async function getListedEans(): Promise<string[]> {
  if (listed && Date.now() - listed.at < LISTED_EANS_KEPT_MS)
    return listed.eans;

  // Sitemap files asked for together share one read.
  pending ??= fetchListedEans().finally(() => {
    pending = null;
  });

  return pending;
}

async function fetchListedEans(): Promise<string[]> {
  const response = await fetch(`${BACKEND_ORIGIN}/api/products/catalog/eans`, {
    cache: "no-store",
    signal: AbortSignal.timeout(LISTED_EANS_TIMEOUT_MS),
  });

  // Throwing makes the sitemap answer 500, which crawlers retry, instead of an empty list.
  if (!response.ok) {
    throw new Error(`Listed EANs answered ${response.status}`);
  }

  const { eans } = listedEansResponseSchema.parse(await response.json());
  listed = { eans, at: Date.now() };

  return eans;
}
