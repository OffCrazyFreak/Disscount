import { useNearbyProducts } from "@/lib/cijene-api/nearby/use-nearby-products";
import cijeneService from "@/lib/cijene-api";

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
    nearbyDay: nearby.day,
  };
}
