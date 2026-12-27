"use client";

import SearchBarForm, {
  type ISearchBarFormProps,
} from "@/components/custom/search/search-bar-form";
import { productSearchDraft } from "@/components/custom/search/search-draft-store";
import type { IUseSearchNavigationResult } from "@/hooks/state/use-search-navigation";

const NO_NAVIGATION: IUseSearchNavigationResult = {
  routeQuery: "",
  isUnchanged: () => true,
  search: () => {},
  syncQuery: () => {},
  openResult: () => {},
};

/** The same field without the address bar, which prebuilt pages cannot read, so it shows in their first HTML. */
export default function ProductSearchBarStandIn(
  props: Omit<ISearchBarFormProps, "navigation" | "draftStore">,
) {
  return (
    <SearchBarForm
      {...props}
      navigation={NO_NAVIGATION}
      draftStore={productSearchDraft}
    />
  );
}
