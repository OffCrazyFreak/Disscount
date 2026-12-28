"use client";

import { useEffect, useState, type ComponentType } from "react";

import {
  setOpeningProduct,
  useOpeningProduct,
} from "@/hooks/state/use-opening-product";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { wantsToSaveData } from "@/lib/offline/save-data";
import { whenIdle } from "@/utils/browser/when-idle";

/** Covers a list with what it already knows of the tapped product; the product's page takes the list and this away. */
export default function OpeningProduct() {
  const product = useOpeningProduct();
  // Kept in state, because React can hold a lazy component back for 300 ms after its code is in.
  const [View, setView] = useState<ComponentType<{
    product: ProductResponse;
  }> | null>(null);

  useEffect(
    () =>
      whenIdle(() => {
        if (wantsToSaveData()) return;

        import("@/features/products/detail/components/opening/opening-product-view").then(
          (view) => setView(() => view.default),
          () => undefined,
        );
      }),
    [],
  );

  useEffect(() => {
    if (!product) return;

    // Another tap, on the header or the bottom bar, replaces the navigation this cover stands for.
    function giveUp(event: Event) {
      const { target } = event;
      if (target instanceof Element && target.closest("[data-opening-product]"))
        return;

      setOpeningProduct(null);
    }

    document.addEventListener("click", giveUp, true);
    // A keyboard reaches the covered list, or a new search, without a click.
    document.addEventListener("focusin", giveUp);
    document.addEventListener("submit", giveUp);
    window.addEventListener("popstate", giveUp);
    // A page the browser keeps for Back would otherwise come back covered.
    window.addEventListener("pagehide", giveUp);

    return () => {
      document.removeEventListener("click", giveUp, true);
      document.removeEventListener("focusin", giveUp);
      document.removeEventListener("submit", giveUp);
      window.removeEventListener("popstate", giveUp);
      window.removeEventListener("pagehide", giveUp);
    };
  }, [product]);

  return product && View && <View product={product} />;
}
