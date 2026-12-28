import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import type { ISearchFilter } from "@/lib/offline/prices/lookup/search-nearby";

/** Barcodes to look up, or words to search the names for. */
export type NearbyRequest =
  { keys: string[] } | { words: string[]; filter: ISearchFilter };

export type INearbyQuestion = NearbyRequest & { id: number };

export interface INearbyAnswer {
  id: number;
  products: INearbyProduct[];
  failure?: string;
}
