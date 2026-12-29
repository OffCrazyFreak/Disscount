import { Metadata } from "next";
import WatchlistClient from "@/features/watchlist/components/watchlist-client";
import OpeningProduct from "@/features/products/detail/components/opening/opening-product";
import WarmProductPage from "@/features/products/detail/components/warm-product-page";
import { pageMetadata } from "@/i18n/alternates";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("watchlist", "/watchlist");
}

// Account-agnostic on purpose: the service worker precaches this page for everyone.
export default function WatchlistPage() {
  return (
    <>
      <WatchlistClient />
      <WarmProductPage />
      <OpeningProduct />
    </>
  );
}
