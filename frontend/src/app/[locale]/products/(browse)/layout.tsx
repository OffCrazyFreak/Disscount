import type { ReactNode } from "react";

import ProductsLandingLinks from "@/app/[locale]/products/(browse)/components/products-landing-links";
import OpeningProduct from "@/features/products/detail/components/opening/opening-product";
import WarmProductPage from "@/features/products/detail/components/warm-product-page";

interface IProductsBrowseLayoutProps {
  children: ReactNode;
}

/** Outside loading.tsx's Suspense boundary, so the crawlable links sit in <main> of the first HTML. */
export default function ProductsBrowseLayout({
  children,
}: IProductsBrowseLayoutProps) {
  return (
    <>
      {children}

      <ProductsLandingLinks />
      <WarmProductPage />
      <OpeningProduct />
    </>
  );
}
