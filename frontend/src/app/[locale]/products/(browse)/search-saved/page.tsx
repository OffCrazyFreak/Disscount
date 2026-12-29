import type { Metadata } from "next";
import { Suspense } from "react";

import SavedSearchShell from "@/features/products/components/saved-search-shell";

export const metadata: Metadata = {
  // A fallback the service worker serves for search addresses, so it has no address of its own.
  alternates: null,
  robots: { index: false, follow: false },
};

// Account-agnostic on purpose: the service worker precaches this page for everyone.
export default function SavedSearchPage() {
  return (
    <Suspense>
      <SavedSearchShell />
    </Suspense>
  );
}
