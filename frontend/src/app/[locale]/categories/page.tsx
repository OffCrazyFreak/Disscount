import type { Metadata, ResolvingMetadata } from "next";
import { withSharePreview } from "@/utils/seo/share-metadata";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";

import CategoryAisleCard from "@/app/[locale]/categories/components/category-aisle-card";
import {
  hubRobots,
  isHubIndexable,
} from "@/app/[locale]/categories/utils/category-page";
import PageBreadcrumbs from "@/components/custom/common/display/page-breadcrumbs";
import { localizedUrl } from "@/i18n/alternates";
import { getCategories } from "@/lib/api/catalog-categories/server";
import { CATEGORIES_PATH } from "@/utils/links/category-links";

export async function generateMetadata(
  _props: PageProps<"/[locale]/categories">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations("categories");

  return withSharePreview(
    {
      title: t("meta.indexTitle"),
      description: t("meta.indexDescription"),
      alternates: { canonical: localizedUrl(CATEGORIES_PATH, locale) },
      ...hubRobots(isHubIndexable(locale)),
    },
    parent,
  );
}

export default async function CategoriesPage() {
  // The backend is not reachable while the Docker image builds, so this renders per request.
  await connection();
  const locale = await getLocale();
  const t = await getTranslations("categories");
  const aisles = (await getCategories()).filter((aisle) => aisle.products > 0);

  return (
    <div className="space-y-6">
      <PageBreadcrumbs
        label={t("breadcrumbs.label")}
        steps={[
          { label: t("breadcrumbs.home"), path: "/" },
          { label: t("breadcrumbs.categories"), path: CATEGORIES_PATH },
        ]}
        locale={locale}
      />

      <h1 className="text-3xl font-bold text-pretty">{t("index.heading")}</h1>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {aisles.map((aisle) => (
          <li key={aisle.id}>
            <CategoryAisleCard aisle={aisle} />
          </li>
        ))}
      </ul>
    </div>
  );
}
