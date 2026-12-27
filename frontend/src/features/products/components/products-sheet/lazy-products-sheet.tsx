"use client";

import dynamic from "next/dynamic";

import { useProductsSheet } from "@/context/products-sheet-context";
import useIsPreloaded from "@/hooks/runtime/use-is-preloaded";
import useEverTrue from "@/hooks/state/use-ever-true";
import { useIsMobile } from "@/hooks/use-mobile";

function loadProductsSheet() {
  return import("@/features/products/components/products-sheet/products-sheet");
}

const ProductsSheet = dynamic(loadProductsSheet, { ssr: false });

/** Mounted before it is asked for, because iOS raises the keyboard only when the field exists during the tap. */
export default function LazyProductsSheet() {
  const { isOpen } = useProductsSheet();
  const isMobile = useIsMobile();
  const isPreloaded = useIsPreloaded(loadProductsSheet, isMobile);
  const isNeeded = useEverTrue(isOpen || isPreloaded);

  return isNeeded ? <ProductsSheet /> : null;
}
