"use client";

import { useRouter } from "@/i18n/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { setOpeningProduct } from "@/hooks/state/use-opening-product";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { isFromPhone } from "@/lib/cijene-api/nearby/nearby-shapes";
import { ProductResponse } from "@/lib/cijene-api/schemas";
import { productPath } from "@/utils/links/product-links";

export function usePrimeProductNavigation() {
  const queryClient = useQueryClient();

  function primeProductNavigation(ean: string, product?: ProductResponse) {
    if (product && !isFromPhone(product)) {
      queryClient.setQueryData(CIJENE_QUERY_KEYS.productByEan(ean), product);
      // Without a chain there is no price to show early, and the page has a view of its own for that.
      if (product.chains.length > 0) setOpeningProduct(product);
    }
  }

  return primeProductNavigation;
}

export default function useProductNavigation() {
  const router = useRouter();
  const primeProductNavigation = usePrimeProductNavigation();

  function navigateToProduct(ean: string, product?: ProductResponse) {
    primeProductNavigation(ean, product);

    router.push(productPath(ean));
  }

  return navigateToProduct;
}
