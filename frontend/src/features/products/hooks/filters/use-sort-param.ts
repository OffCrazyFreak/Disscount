"use client";

import { useSearchParams } from "next/navigation";

import { usePathname, useRouter } from "@/i18n/navigation";
import type { ProductSort } from "@/lib/cijene-api/schemas";
import { sortInAddress } from "@/lib/cijene-api/utils/search-in-address";

/** The search order kept in the URL as `sort`, best match when absent or unknown. */
export default function useSortParam(): [
  ProductSort,
  (sort: ProductSort) => void,
] {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const sort = sortInAddress(searchParams);

  function setSort(next: ProductSort) {
    const params = new URLSearchParams(searchParams.toString());

    if (next === "best") params.delete("sort");
    else params.set("sort", next);

    const queryString = params.toString();
    router.replace(queryString ? `${pathname}?${queryString}` : pathname, {
      scroll: false,
    });
  }

  return [sort, setSort];
}
