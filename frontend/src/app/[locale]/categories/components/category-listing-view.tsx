import { getLocale, getTranslations } from "next-intl/server";

import CategoryIntro from "@/app/[locale]/categories/components/category-intro";
import CategoryPagination from "@/app/[locale]/categories/components/category-pagination";
import CategoryProductList from "@/app/[locale]/categories/components/category-product-list";
import CategoryTypeLinks from "@/app/[locale]/categories/components/category-type-links";
import type { ICategoryListingPage } from "@/app/[locale]/categories/utils/category-listing";
import {
  aisleName,
  typeName,
} from "@/app/[locale]/categories/utils/category-names";
import { categoryPriceFacts } from "@/app/[locale]/categories/utils/category-price-facts";
import PageBreadcrumbs from "@/components/custom/common/display/page-breadcrumbs";
import OpeningProduct from "@/features/products/detail/components/opening/opening-product";
import WarmProductPage from "@/features/products/detail/components/warm-product-page";
import { CATEGORIES_PATH, aislePath } from "@/utils/links/category-links";

interface ICategoryListingViewProps {
  listing: ICategoryListingPage;
}

/** An aisle's or a type's page: where it sits, its types when an aisle, and a page of its products with prices. */
export default async function CategoryListingView({
  listing: { aisle, type, page, totalPages, listing, pathAt },
}: ICategoryListingViewProps) {
  const locale = await getLocale();
  const t = await getTranslations("categories");
  const tAisles = await getTranslations("aisles");
  const aisleLabel = aisleName(tAisles, aisle, locale);
  const name = type ? typeName(t, type, locale) : aisleLabel;

  return (
    <div className="space-y-4">
      <PageBreadcrumbs
        label={t("breadcrumbs.label")}
        locale={locale}
        steps={[
          { label: t("breadcrumbs.home"), path: "/" },
          { label: t("breadcrumbs.categories"), path: CATEGORIES_PATH },
          { label: aisleLabel, path: aislePath(aisle.slug) },
          ...(type ? [{ label: name, path: pathAt(1) }] : []),
        ]}
      />

      <h1 className="text-3xl font-bold text-pretty">{name}</h1>

      <CategoryIntro
        productCount={listing.total}
        facts={categoryPriceFacts(listing.products)}
      />

      {!type && <CategoryTypeLinks aisle={aisle} />}

      {listing.products.length > 0 ? (
        <CategoryProductList products={listing.products} />
      ) : (
        <p className="text-muted-foreground">{t("empty")}</p>
      )}

      <WarmProductPage />
      <OpeningProduct />
      <CategoryPagination pathAt={pathAt} page={page} totalPages={totalPages} />
    </div>
  );
}
