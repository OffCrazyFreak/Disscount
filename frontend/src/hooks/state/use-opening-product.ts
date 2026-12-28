import { useEffect, useState } from "react";

import type { ProductResponse } from "@/lib/cijene-api/schemas";

let show: ((product: ProductResponse | null) => void) | null = null;

/** Shows the tapped product on a page that has a cover for it, or takes it away with null. */
export function setOpeningProduct(product: ProductResponse | null) {
  show?.(product);
}

/** The tapped product whose page is on its way, for the one cover a page has. */
export function useOpeningProduct() {
  const [product, setProduct] = useState<ProductResponse | null>(null);

  useEffect(() => {
    show = setProduct;

    return () => {
      show = null;
    };
  }, []);

  return product;
}
