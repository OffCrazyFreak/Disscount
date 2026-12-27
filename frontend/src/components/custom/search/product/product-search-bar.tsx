"use client";

import { useRef } from "react";

import SearchBar, {
  type ISearchBarProps,
} from "@/components/custom/search/search-bar";
import { productSearchDraft } from "@/components/custom/search/search-draft-store";
import { useEarlySearchTyping } from "@/components/custom/search/product/use-early-search-typing";
import { markProductSearchSubmitted } from "@/components/custom/search/product/use-record-product-search";

type IProductSearchBarProps = Omit<
  ISearchBarProps,
  "searchRoute" | "draftStore" | "autoSearch" | "shallow" | "suggestions"
>;

/** Several can share a screen, each with its own submit button, so they mirror one draft. */
export default function ProductSearchBar({
  onSubmitted,
  inputRef,
  ...props
}: IProductSearchBarProps) {
  const ownInputRef = useRef<HTMLInputElement>(null);
  const fieldRef = inputRef ?? ownInputRef;
  useEarlySearchTyping(fieldRef);

  return (
    <SearchBar
      {...props}
      inputRef={fieldRef}
      searchRoute="/products"
      draftStore={productSearchDraft}
      suggestions
      onSubmitted={(query) => {
        markProductSearchSubmitted(query);
        onSubmitted?.(query);
      }}
    />
  );
}
