"use client";

import { useSearchParams } from "next/navigation";

import type { ProductSort } from "@/lib/cijene-api/schemas";
import { sortInAddress } from "@/lib/cijene-api/utils/search-in-address";
import { writeAddressParams } from "@/utils/browser/address-params";

/** The search order kept in the URL as `sort`, best match when absent or unknown. */
export default function useSortParam(): [
  ProductSort,
  (sort: ProductSort) => void,
] {
  const searchParams = useSearchParams();
  const sort = sortInAddress(searchParams);

  function setSort(next: ProductSort) {
    const params = new URLSearchParams(searchParams.toString());

    if (next === "best") params.delete("sort");
    else params.set("sort", next);

    writeAddressParams(params, "replace");
  }

  return [sort, setSort];
}
