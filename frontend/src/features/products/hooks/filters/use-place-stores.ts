import { useMemo } from "react";

import { useStoreDirectory } from "@/lib/api/store-directory";

/** The stores of the picked places as "chain code", from the saved store list; null without a place filter. */
export default function usePlaceStores(
  selectedLocations: string[],
  selectedSourceCities: string[],
): string[] | null {
  const { data: directory } = useStoreDirectory({ enabled: false });
  const hasPlaces = selectedLocations.length > 0;

  return useMemo(() => {
    if (!hasPlaces) return null;

    const cities = new Set(selectedSourceCities);

    return (
      directory?.stores
        .filter(({ city }) => city !== null && cities.has(city.trim()))
        .map(({ chain, code }) => `${chain} ${code}`) ?? []
    );
  }, [hasPlaces, directory, selectedSourceCities]);
}
