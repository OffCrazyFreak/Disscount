import { useSyncExternalStore } from "react";

import type { ProductResponse } from "@/lib/cijene-api/schemas";

let opening: ProductResponse | null = null;
const listeners = new Set<() => void>();

/** The tapped product whose page is on its way, or null once it is in or the tap was given up. */
export function setOpeningProduct(product: ProductResponse | null) {
  // On a page without the cover it would stay set and cover the next list that opens.
  opening = listeners.size > 0 ? product : null;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function useOpeningProduct() {
  return useSyncExternalStore(
    subscribe,
    () => opening,
    () => null,
  );
}
