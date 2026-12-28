import type { SearchProductsParams } from "@/lib/cijene-api/schemas";
import { isWellFormedProductId } from "@/utils/links/product-id";

/** A typed barcode takes the product lookup first, which also finds a product no store offers now. */
export function canBeBarcodeLookup({
  q,
  fuzzy,
  date,
  chains,
  city,
  page,
  category,
  brand,
}: SearchProductsParams) {
  return (
    fuzzy === undefined &&
    !date &&
    !chains &&
    !city?.length &&
    !page &&
    !category?.length &&
    !brand?.length &&
    isWellFormedProductId(q)
  );
}
