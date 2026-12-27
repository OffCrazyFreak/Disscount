import { useNearbyProducts } from "@/lib/cijene-api/nearby/use-nearby-products";
import cijeneService from "@/lib/cijene-api";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { httpStatus } from "@/lib/offline/writes/failure-policy";

/** A product as online, or from the files on this phone while the internet cannot answer. */
export function useProductOrNearby(ean: string) {
  const online = cijeneService.useGetProductByEan({ ean });
  const nearby = useNearbyProducts([ean], [online]);
  const product = nearby.products.get(ean);

  return {
    ...online,
    data: product ?? online.data,
    isLoading:
      (online.isLoading || (nearby.isLooking && !online.data)) && !product,
    // A 404 is an answer: there is no such product.
    hasFailed:
      hasLoadFailed(online) &&
      !product &&
      !nearby.isLooking &&
      httpStatus(online.error) !== 404,
    nearbyDay: nearby.day,
  };
}
