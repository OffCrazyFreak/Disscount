"use client";

import useIsPreloaded from "@/hooks/runtime/use-is-preloaded";
import { wantsToSaveData } from "@/lib/offline/save-data";

async function loadProductPageCode() {
  if (wantsToSaveData()) return;

  await import("@/features/products/detail/components/product-detail-client");
}

/** Gets the product page's code running while a list of products is idle, so a tap only has to draw it. */
export default function WarmProductPage() {
  useIsPreloaded(loadProductPageCode, true);

  return null;
}
