"use client";

import SavedProductClient from "@/features/products/detail/components/saved-product-client";
import { usePathname } from "@/i18n/navigation";

/** The service worker serves this one page for every product it cannot load, so the id comes from the address. */
export default function SavedProductShell() {
  const ean = usePathname().split("/")[2] ?? "";

  return <SavedProductClient ean={ean} />;
}
