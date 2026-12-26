import type { Metadata, ResolvingMetadata } from "next";

import CategoryListingView from "@/app/[locale]/categories/components/category-listing-view";
import { categoryListingPage } from "@/app/[locale]/categories/utils/category-listing";
import { categoryListingMetadata } from "@/app/[locale]/categories/utils/category-listing-metadata";

type AislePageProps = PageProps<"/[locale]/categories/[slug]">;

async function load(props: AislePageProps) {
  const { slug } = await props.params;

  return categoryListingPage({
    aisle: slug,
    page: (await props.searchParams).page,
  });
}

export async function generateMetadata(
  props: AislePageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return categoryListingMetadata(await load(props), parent);
}

export default async function AislePage(props: AislePageProps) {
  // No loading.tsx sits above this page, so the 404 status and the redirect still hold.
  return <CategoryListingView listing={await load(props)} />;
}
