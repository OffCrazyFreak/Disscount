"use client";

import SearchBarForm, {
  type ISearchBarFormProps,
} from "@/components/custom/search/search-bar-form";
import {
  type IUseSearchNavigationOptions,
  useSearchNavigation,
} from "@/hooks/state/use-search-navigation";

export interface ISearchBarProps
  extends Omit<ISearchBarFormProps, "navigation">, IUseSearchNavigationOptions {
  searchRoute: string;
}

export default function SearchBar({
  searchRoute,
  shallow,
  onSearch,
  ...form
}: ISearchBarProps) {
  const navigation = useSearchNavigation(searchRoute, { shallow, onSearch });

  return <SearchBarForm {...form} navigation={navigation} />;
}
