"use client";

import { useSearchParams } from "next/navigation";

import { usePathname, useRouter } from "@/i18n/navigation";
import { PRODUCT_SORTS, type ProductSort } from "@/lib/cijene-api/schemas";

function isProductSort(value: string | null): value is ProductSort {
  return PRODUCT_SORTS.includes(value as ProductSort);
}

/** The search order kept in the URL as `sort`, best match when absent or unknown. */
export default function useSortParam(): [
  ProductSort,
  (sort: ProductSort) => void,
] {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const value = searchParams.get("sort");
  const sort = isProductSort(value) ? value : "best";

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
