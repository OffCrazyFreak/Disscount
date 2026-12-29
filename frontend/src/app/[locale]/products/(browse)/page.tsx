import type { Metadata, ResolvingMetadata } from "next";
import { withSharePreview } from "@/utils/seo/share-metadata";
import { connection } from "next/server";
import { Suspense } from "react";
import ProductsClient from "@/features/products/components/products-client";
import SearchBarSkeleton from "@/components/custom/search/search-bar-skeleton";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import { pageMetadata } from "@/i18n/alternates";

export async function generateMetadata(
  _props: PageProps<"/[locale]/products">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return withSharePreview(await pageMetadata("products", "/products"), parent);
}

export default async function ProductsPage() {
  // A prebuilt page does not know the address, so its first HTML would hold only the fallback below.
  await connection();

  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <SearchBarSkeleton />
          <div className="flex items-center justify-center py-12">
            <BlockLoadingSpinner />
          </div>
        </div>
      }
    >
      <ProductsClient />
    </Suspense>
  );
}
