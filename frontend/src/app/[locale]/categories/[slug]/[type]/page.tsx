import type { Metadata, ResolvingMetadata } from "next";

import CategoryListingView from "@/app/[locale]/categories/components/category-listing-view";
import { categoryListingPage } from "@/app/[locale]/categories/utils/category-listing";
import { categoryListingMetadata } from "@/app/[locale]/categories/utils/category-listing-metadata";

type TypePageProps = PageProps<"/[locale]/categories/[slug]/[type]">;

async function load(props: TypePageProps) {
  const { slug, type } = await props.params;

  return categoryListingPage({
    aisle: slug,
    type,
    page: (await props.searchParams).page,
  });
}

export async function generateMetadata(
  props: TypePageProps,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  return categoryListingMetadata(await load(props), parent);
}

export default async function TypePage(props: TypePageProps) {
  // No loading.tsx sits above this page, so the 404 status and the redirect still hold.
  return <CategoryListingView listing={await load(props)} />;
}
