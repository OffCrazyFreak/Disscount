"use client";

import { useSearchParams } from "next/navigation";

import { writeAddressParams } from "@/utils/browser/address-params";

export type ProductFilterKey = "chain" | "location" | "category" | "brand";

export const FILTER_KEYS: ProductFilterKey[] = [
  "chain",
  "location",
  "category",
  "brand",
];

export interface IFilterParamsResult {
  setFilter: (key: ProductFilterKey, values: string[]) => void;
  /** Writes several filters in one URL update (a per-key loop would race) */
  setFilters: (updates: Partial<Record<ProductFilterKey, string[]>>) => void;
  clearFilters: () => void;
}

export default function useFilterParams(): IFilterParamsResult {
  const searchParams = useSearchParams();

  function replaceParams(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString());
    mutate(params);
    writeAddressParams(params, "replace");
  }

  function setFilters(updates: Partial<Record<ProductFilterKey, string[]>>) {
    replaceParams((params) => {
      for (const [key, values] of Object.entries(updates)) {
        // One param per value: a category or brand may itself contain a comma.
        params.delete(key);
        values?.forEach((value) => params.append(key, value));
      }
    });
  }

  function setFilter(key: ProductFilterKey, values: string[]) {
    setFilters({ [key]: values });
  }

  function clearFilters() {
    replaceParams((params) => FILTER_KEYS.forEach((key) => params.delete(key)));
  }

  return { setFilter, setFilters, clearFilters };
}
