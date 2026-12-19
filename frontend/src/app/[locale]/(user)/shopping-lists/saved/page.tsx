import { Metadata } from "next";
import { pageMetadata } from "@/i18n/alternates";
import { SAVED_LIST_PAGE_PATH } from "@/lib/pwa/precached-pages";
import SavedShoppingListClient from "@/features/shopping-lists/detail/components/saved-shopping-list-client";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("shoppingListDetail", SAVED_LIST_PAGE_PATH);
}

// Account-agnostic on purpose: the service worker precaches this page for everyone.
export default function SavedShoppingListPage() {
  return <SavedShoppingListClient />;
}
