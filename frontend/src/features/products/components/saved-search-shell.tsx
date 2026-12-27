"use client";

import { useSearchParams } from "next/navigation";

import ProductsClient from "@/features/products/components/products-client";

/** The service worker serves this one page for every search it cannot load, so the words come from the address. */
export default function SavedSearchShell() {
  return <ProductsClient query={useSearchParams().get("q") ?? ""} />;
}
