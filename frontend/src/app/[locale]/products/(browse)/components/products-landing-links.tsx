import { unstable_cache } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";

import { isHubIndexable } from "@/app/[locale]/categories/utils/category-page";
import { aisleName } from "@/app/[locale]/categories/utils/category-names";
import IntentLink from "@/components/custom/common/links/intent-link";
import SimilarProducts from "@/features/products/detail/components/similar-products";
import { Link } from "@/i18n/navigation";
import { DEFAULT_LOCALE } from "@/i18n/locales";
import {
  OPTIONAL_LOOKUP_TIMEOUT_MS,
  getAisleFirstPages,
  getCategories,
} from "@/lib/api/catalog-categories/server";
import type { CategoryAisle } from "@/lib/api/types";
import { CATEGORIES_PATH, aislePath } from "@/utils/links/category-links";

// Enough to give each aisle a few links in without the list outgrowing the search above it.
const POPULAR_PER_AISLE = 2;

interface INamedProduct {
  ean: string;
  name: string;
  brand: string | null;
}

const POPULAR_REVALIDATE_SECONDS = 10 * 60;

async function findPopularProducts(aisleIds: string[]) {
  const listings = await getAisleFirstPages(
    aisleIds,
    OPTIONAL_LOOKUP_TIMEOUT_MS,
    POPULAR_PER_AISLE,
  );
  const products = listings.flatMap((listing) =>
    (listing?.products ?? [])
      .flatMap(({ ean, name, brand }) =>
        name ? [{ ean, name, brand: brand ?? null }] : [],
      )
      .slice(0, POPULAR_PER_AISLE),
  );

  return { products, isComplete: !listings.includes(null) };
}

class IncompleteListingsError extends Error {
  constructor(readonly products: INamedProduct[]) {
    super("Some aisles did not answer in time");
  }
}

// Two names from each aisle are one request per aisle, too many to repeat on every visit.
const findCachedPopularProducts = unstable_cache(
  async (aisleIds: string[]): Promise<INamedProduct[]> => {
    const { products, isComplete } = await findPopularProducts(aisleIds);
    // Thrown, because what throws is never kept, so missing links come back on the next visit.
    if (!isComplete) throw new IncompleteListingsError(products);

    return products;
  },
  ["products-landing-popular"],
  { revalidate: POPULAR_REVALIDATE_SECONDS },
);

async function popularProducts(
  aisles: CategoryAisle[],
): Promise<INamedProduct[]> {
  try {
    return await findCachedPopularProducts(aisles.map((aisle) => aisle.id));
  } catch (error) {
    if (error instanceof IncompleteListingsError) return error.products;
    throw error;
  }
}

/** Null on a backend outage, because the search above must still render. */
async function loadLandingLinks() {
  try {
    const aisles = await getCategories(OPTIONAL_LOOKUP_TIMEOUT_MS);
    // The same aisles the sitemap lists, so links and sitemap agree on what to crawl.
    const hubs = aisles.filter((aisle) =>
      isHubIndexable(DEFAULT_LOCALE, aisle),
    );

    return {
      categoryCount: hubs.length,
      productCount: hubs.reduce((sum, aisle) => sum + aisle.products, 0),
      hubs,
      popular: await popularProducts(hubs),
    };
  } catch (error) {
    console.warn("[products] landing links unavailable", error);

    return null;
  }
}

/** Server HTML under the browser-rendered search, so crawlers reach the hubs and products. */
export default async function ProductsLandingLinks() {
  const locale = await getLocale();
  const t = await getTranslations("products");
  const tAisles = await getTranslations("aisles");
  const links = await loadLandingLinks();

  const allCategoriesLink = (
    <Link href={CATEGORIES_PATH} className="text-primary hover:underline">
      {t("browseCategories")}
    </Link>
  );

  if (!links) {
    return <p className="mt-6 text-center text-sm">{allCategoriesLink}</p>;
  }

  return (
    <div className="mt-8 space-y-6">
      <p className="text-muted-foreground text-pretty">
        {t("landing.intro", {
          products: links.productCount,
          categories: links.categoryCount,
        })}
      </p>

      <section aria-labelledby="landing-categories" className="space-y-3">
        <h2 id="landing-categories" className="text-lg font-semibold">
          {t("landing.categoriesHeading")}
        </h2>

        {links.hubs.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {links.hubs.map((hub) => (
              <li key={hub.id}>
                <IntentLink
                  href={aislePath(hub.slug)}
                  className="inline-flex rounded-full border bg-card px-3 py-1.5 text-sm font-medium shadow-sm transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {aisleName(tAisles, hub, locale)}
                </IntentLink>
              </li>
            ))}
          </ul>
        )}

        <p className="text-sm">{allCategoriesLink}</p>
      </section>

      {links.popular.length > 0 && (
        <SimilarProducts
          heading={t("landing.popularHeading")}
          products={links.popular}
        />
      )}
    </div>
  );
}
