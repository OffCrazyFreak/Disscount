"use client";

import ProductDetailClient from "@/features/products/detail/components/product-detail-client";
import { zagrebClock } from "@/lib/store-hours/zagreb-clock";

interface ISavedProductClientProps {
  ean: string;
}

/** The product as this device saved it; it renders after the restore, so it needs no date from a server render. */
export default function SavedProductClient({ ean }: ISavedProductClientProps) {
  return <ProductDetailClient ean={ean} today={zagrebClock(new Date()).date} />;
}
