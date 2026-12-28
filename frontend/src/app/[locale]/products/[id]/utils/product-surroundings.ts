import "server-only";

import {
  productPlacement,
  type IProductPlacement,
} from "@/app/[locale]/products/[id]/utils/product-placement";
import {
  similarProducts,
  type ISimilarProduct,
} from "@/app/[locale]/products/[id]/utils/similar-products";
import {
  OPTIONAL_LOOKUP_TIMEOUT_MS,
  getCategoryProducts,
} from "@/lib/api/catalog-categories/server";
import {
  getVerifiedMainPhotoUrl,
  getVerifiedProductImages,
} from "@/lib/api/product-images/server";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

/** The first page of the product's type, sold in most chains first. */
async function categoryNeighbours(
  placement: IProductPlacement | null,
): Promise<ProductResponse[]> {
  if (!placement) return [];

  try {
    const listing = await getCategoryProducts(
      placement.aisle.id,
      placement.type.id,
      1,
      OPTIONAL_LOOKUP_TIMEOUT_MS,
    );

    return listing?.products ?? [];
  } catch (error) {
    console.warn("[catalog] similar products lookup failed", error);

    return [];
  }
}

async function placementAndSimilar(ean: string): Promise<{
  placement: IProductPlacement | null;
  similar: ISimilarProduct[];
}> {
  const placement = await productPlacement(ean);
  const neighbours = await categoryNeighbours(placement);

  return {
    placement,
    similar: similarProducts(neighbours, placement?.key ?? ean),
  };
}

/** What the page shows around the product. Every lookup answers empty on failure, so this never rejects. */
export async function productSurroundings(ean: string) {
  const [photos, photoUrl, { placement, similar }] = await Promise.all([
    getVerifiedProductImages(ean),
    getVerifiedMainPhotoUrl(ean),
    placementAndSimilar(ean),
  ]);

  return { photos, photoUrl, placement, similar };
}
