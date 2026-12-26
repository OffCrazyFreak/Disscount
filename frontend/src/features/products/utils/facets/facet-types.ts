export interface IFacetOption {
  value: string;
  count: number;
}

export interface IProductFacets {
  chains: IFacetOption[];
  locations: IFacetOption[];
}

export interface IFacetSelections {
  chains: string[];
  locations: string[];
}

export interface IIndexedProduct {
  chainCodes: Set<string>;
}

export interface ILocationChains {
  name: string;
  chains: Set<string>;
}

/** Normalized once so matchers and counters compare sets rather than re-normalizing per product. */
export interface IFacetQuery {
  indexed: IIndexedProduct[];
  locations: ILocationChains[];
  selectedChains: Set<string>;
  /** Chain codes across the selected cities; null when no city is selected */
  selectedLocationChains: Set<string> | null;
}
