import { mapCustomAttribution } from "@/features/map/utils/canvas/map-attribution";
import { useStoreDirectory } from "@/lib/api/store-directory";

/** The map's own credits, DGU's with the register date from the cached store list. */
export function useMapAttribution(): string[] {
  const { data } = useStoreDirectory();

  return mapCustomAttribution(data?.dguDate);
}
