import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import SavedProductShell from "@/features/products/detail/components/saved-product-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("productDetail");

  return {
    title: t("meta.title"),
    // A fallback the service worker serves for product addresses, so it has no address of its own.
    alternates: null,
    robots: { index: false, follow: false },
  };
}

// Account-agnostic on purpose: the service worker precaches this page for everyone.
export default function SavedProductPage() {
  return <SavedProductShell />;
}
