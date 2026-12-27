"use client";

import SearchBarForm, {
  type ISearchBarFormProps,
} from "@/components/custom/search/search-bar-form";
import { useSearchNavigation } from "@/hooks/state/use-search-navigation";

export interface ISearchBarProps extends Omit<
  ISearchBarFormProps,
  "navigation"
> {
  searchRoute: string;
  /** Updates `q` in place, without a server render, keeping the hash */
  shallow?: boolean;
}

export default function SearchBar({
  searchRoute,
  shallow = false,
  ...form
}: ISearchBarProps) {
  const navigation = useSearchNavigation(searchRoute, { shallow });

  return <SearchBarForm {...form} navigation={navigation} />;
}
