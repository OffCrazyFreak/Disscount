"use client";

import { useLocale } from "next-intl";

import SearchBarForm, {
  type ISearchBarFormProps,
} from "@/components/custom/search/search-bar-form";
import { STAND_IN_ATTRIBUTE } from "@/components/custom/search/product/use-early-search-typing";
import type { IUseSearchNavigationResult } from "@/hooks/state/use-search-navigation";
import { localePath } from "@/i18n/locale-path";

const NO_NAVIGATION: IUseSearchNavigationResult = {
  routeQuery: "",
  isUnchanged: () => true,
  search: () => {},
  syncQuery: () => {},
  openResult: () => {},
};

type IProductSearchBarStandInProps = Omit<
  ISearchBarFormProps,
  "navigation" | "draftStore" | "action" | "name"
>;

/** The first HTML of a prebuilt page, which cannot read the address; the browser can send it before scripts run. */
export default function ProductSearchBarStandIn(
  props: IProductSearchBarStandInProps,
) {
  const locale = useLocale();

  return (
    <div {...{ [STAND_IN_ATTRIBUTE]: "" }}>
      <SearchBarForm
        {...props}
        action={localePath(locale, "/products")}
        name="q"
        navigation={NO_NAVIGATION}
      />
    </div>
  );
}
