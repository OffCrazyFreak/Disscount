"use client";

import { useRouter } from "@/i18n/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { isFromPhone } from "@/lib/cijene-api/nearby/nearby-shapes";
import { ProductResponse } from "@/lib/cijene-api/schemas";
import { productPath } from "@/utils/links/product-links";

export function usePrimeProductNavigation() {
  const queryClient = useQueryClient();

  function primeProductNavigation(ean: string, product?: ProductResponse) {
    if (product && !isFromPhone(product)) {
      queryClient.setQueryData(CIJENE_QUERY_KEYS.productByEan(ean), product);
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
