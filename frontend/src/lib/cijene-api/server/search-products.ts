import "server-only";
import {
  upstreamProductResponseSchema,
  upstreamProductSearchResponseSchema,
  type SearchProductsParams,
} from "@/lib/cijene-api/schemas";
import { getServerProductData } from "@/lib/cijene-api/server/get-product";
import { fetchOwnSearch } from "@/lib/cijene-api/server/backend/own-prices";
import { searchProductsWithFuzzyFallback } from "@/lib/cijene-api/utils/product-search-fallback";
import { isWellFormedProductId } from "@/utils/links/product-id";

function canBeBarcodeLookup({
  q,
  fuzzy,
  date,
  chains,
  page,
  category,
  brand,
}: SearchProductsParams) {
  return (
    fuzzy === undefined &&
    !date &&
    !chains &&
    !page &&
    !category?.length &&
    !brand?.length &&
    isWellFormedProductId(q)
  );
}

// cijene.dev answers one page in its own order, so a later page of its fallback is empty.
async function hostedFirstPage(params: SearchProductsParams) {
  return params.page
    ? { data: { products: [] } }
    : searchProductsWithFuzzyFallback(params);
}

// cijene.dev takes no brand and knows none of our aisles, so what it cannot filter is not shown as filtered.
async function hostedFilteredPage(params: SearchProductsParams) {
  if (params.category?.length) return { data: { products: [] } };

  const answer = await hostedFirstPage(params);
  if (!params.brand?.length) return answer;

  const picked = new Set(params.brand.map((brand) => brand.toLowerCase()));
  const { products } = upstreamProductSearchResponseSchema.parse(answer.data);

  return {
    data: {
      products: products.filter(
        ({ brand }) => brand && picked.has(brand.toLowerCase()),
      ),
    },
  };
}

/** A typed barcode takes the product lookup first, which also finds a product no store offers now. */
export async function searchProducts(
  params: SearchProductsParams,
): Promise<{ data: unknown }> {
  if (canBeBarcodeLookup(params)) {
    const result = await getServerProductData(params.q);

    if (result.status === "found") {
      const parsed = upstreamProductResponseSchema.safeParse(result.product);

      if (parsed.success) {
        return { data: { products: [parsed.data] } };
      }
    }
  }

  // A dated search asks for a past day, which only cijene.dev answers; fuzzy is its own matching mode.
  if (params.date || params.fuzzy !== undefined) {
    return hostedFirstPage(params);
  }

  return fetchOwnSearch(params, () => hostedFilteredPage(params));
}
