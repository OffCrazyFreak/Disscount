import { Suspense } from "react";
import { Metadata } from "next";
import ShoppingListsClient from "@/features/shopping-lists/components/shopping-lists-client";
import { pageMetadata } from "@/i18n/alternates";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("shoppingLists", "/shopping-lists");
}

// Account-agnostic on purpose: the service worker precaches this page for everyone.
export default function ShoppingListsPage() {
  return (
    <Suspense fallback={null}>
      <ShoppingListsClient />
    </Suspense>
  );
}
