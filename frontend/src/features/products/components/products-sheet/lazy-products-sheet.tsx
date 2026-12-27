"use client";

import dynamic from "next/dynamic";

import { useProductsSheet } from "@/context/products-sheet-context";
import useIsIdleReached from "@/hooks/runtime/use-is-idle-reached";
import useEverTrue from "@/hooks/state/use-ever-true";
import { useIsMobile } from "@/hooks/use-mobile";

const ProductsSheet = dynamic(
  () => import("@/features/products/components/products-sheet/products-sheet"),
  { ssr: false },
);

/** Mounted before it is asked for, because iOS raises the keyboard only when the field exists during the tap. */
export default function LazyProductsSheet() {
  const { isOpen } = useProductsSheet();
  const isMobile = useIsMobile();
  const isIdleReached = useIsIdleReached();
  const isNeeded = useEverTrue(isOpen || (isMobile && isIdleReached));

  return isNeeded ? <ProductsSheet /> : null;
}
