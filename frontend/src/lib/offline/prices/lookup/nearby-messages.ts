import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";

export interface INearbyQuestion {
  id: number;
  keys: string[];
}

export interface INearbyAnswer {
  id: number;
  products: INearbyProduct[];
  failure?: string;
}
