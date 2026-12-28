"use client";

import { useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { usePathname } from "@/i18n/navigation";
import SearchBar, {
  type ISearchBarProps,
} from "@/components/custom/search/search-bar";
import { productSearchDraft } from "@/components/custom/search/search-draft-store";
import { useEarlySearchTyping } from "@/components/custom/search/product/use-early-search-typing";
import { startSearch } from "@/lib/cijene-api/query-hooks";
import { searchInAddress } from "@/lib/cijene-api/utils/search-in-address";
import { markProductSearchSubmitted } from "@/components/custom/search/product/use-record-product-search";

const PRODUCTS_ROUTE = "/products";

type IProductSearchBarProps = Omit<
  ISearchBarProps,
  | "searchRoute"
  | "draftStore"
  | "autoSearch"
  | "shallow"
  | "onSearch"
  | "suggestions"
>;

/** Several can share a screen, each with its own submit button, so they mirror one draft. */
export default function ProductSearchBar({
  onSubmitted,
  inputRef,
  ...props
}: IProductSearchBarProps) {
  const queryClient = useQueryClient();
  const isOnProducts = usePathname() === PRODUCTS_ROUTE;
  const ownInputRef = useRef<HTMLInputElement>(null);
  const fieldRef = inputRef ?? ownInputRef;
  useEarlySearchTyping(fieldRef);

  return (
    <SearchBar
      {...props}
      inputRef={fieldRef}
      searchRoute={PRODUCTS_ROUTE}
      shallow
      draftStore={productSearchDraft}
      suggestions
      onSearch={(address) => {
        startSearch(queryClient, searchInAddress(address));
        // No page opens, so nothing else brings the new results' first rows into view.
        if (isOnProducts) window.scrollTo({ top: 0, behavior: "instant" });
      }}
      onSubmitted={(query) => {
        markProductSearchSubmitted(query);
        onSubmitted?.(query);
      }}
    />
  );
}
