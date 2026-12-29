import type { Metadata, ResolvingMetadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import {
  aisleName,
  typeName,
} from "@/app/[locale]/categories/utils/category-names";
import type { ICategoryListingPage } from "@/app/[locale]/categories/utils/category-listing";
import {
  hubRobots,
  isHubIndexable,
} from "@/app/[locale]/categories/utils/category-page";
import { localizedUrl } from "@/i18n/alternates";
import { withSharePreview } from "@/utils/seo/share-metadata";

/** The title, description and canonical of an aisle's or type's page. */
export async function categoryListingMetadata(
  { aisle, type, page, pathAt, listing }: ICategoryListingPage,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const locale = await getLocale();
  const [t, tAisles] = await Promise.all([
    getTranslations("categories"),
    getTranslations("aisles"),
  ]);
  const name = type
    ? typeName(t, type, locale)
    : aisleName(tAisles, aisle, locale);
  // The listing's own total, since the tree's counts can lag it for minutes after an import.
  const products = listing.total;

  return withSharePreview(
    {
      title:
        page > 1
          ? t("meta.categoryPageTitle", { name, page })
          : t("meta.categoryTitle", { name }),
      description: t("meta.categoryDescription", {
        name,
        count: products,
      }),
      // No hreflang: only the Croatian hub can be indexed, and Google ignores a set whose other members are noindex.
      alternates: { canonical: localizedUrl(pathAt(page), locale) },
      ...hubRobots(isHubIndexable(locale, { products })),
    },
    parent,
  );
}
