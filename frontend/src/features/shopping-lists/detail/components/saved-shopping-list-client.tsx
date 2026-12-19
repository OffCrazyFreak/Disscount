"use client";

import ShoppingListDetailClient from "@/features/shopping-lists/detail/components/shopping-list-detail-client";
import { usePathname } from "@/i18n/navigation";

/** The service worker serves this one stored page for every list address, so the id comes from the address. */
export default function SavedShoppingListClient() {
  const listId = usePathname().split("/")[2] ?? "";

  return <ShoppingListDetailClient listId={listId} />;
}
