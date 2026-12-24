import { useQueryClient } from "@tanstack/react-query";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import type { IOnlineRead } from "@/lib/cijene-api/nearby/use-is-stuck";
import { useNearbyProducts } from "@/lib/cijene-api/nearby/use-nearby-products";
import type {
  ProductResponse,
  SearchProductsParams,
} from "@/lib/cijene-api/schemas";
import { canBeBarcodeLookup } from "@/lib/cijene-api/utils/can-be-barcode-lookup";
import { isSameProduct } from "@/utils/links/product-id";

interface ISearchRead extends IOnlineRead {
  products: ProductResponse[] | undefined;
}

/** For a scanned or typed barcode, the product as this phone knows it until the search answers. */
export function useNearbyMatch(
  search: SearchProductsParams,
  { products, fetchStatus, error }: ISearchRead,
): ProductResponse | undefined {
  const queryClient = useQueryClient();
  const isBarcode = canBeBarcodeLookup(search);
  const online = products?.find(({ ean }) => isSameProduct(ean, search.q));
  const saved = isBarcode
    ? queryClient.getQueryData<ProductResponse>(
        CIJENE_QUERY_KEYS.productByEan(search.q),
      )
    : undefined;
  const nearby = useNearbyProducts(
    isBarcode ? [search.q] : [],
    isBarcode ? [{ data: online ?? saved, fetchStatus, error }] : [],
  ).products.get(search.q);

  if (nearby) return nearby;

  const isUnanswered = fetchStatus !== "idle" || Boolean(error);

  return online || !isUnanswered ? undefined : saved;
}
