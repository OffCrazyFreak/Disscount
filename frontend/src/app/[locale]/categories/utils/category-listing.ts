import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";

import { permanentRedirect } from "@/i18n/navigation";
import {
  CATEGORY_PAGE_SIZE,
  getCategories,
  getCategoryProducts,
  type ICategoryListing,
} from "@/lib/api/catalog-categories/server";
import type { CategoryAisle, CategoryType } from "@/lib/api/types";
import {
  isPageInRange,
  pageGuard,
  parsePageParam,
} from "@/app/[locale]/categories/utils/category-page";
import { aislePath, typePath } from "@/utils/links/category-links";

// CategoryController accepts zero-based pages through 2500. Public links start at one.
const LAST_CATEGORY_PAGE = 2501;

interface ICategoryListingParams {
  aisle: string;
  type?: string;
  page: string | string[] | undefined;
}

export interface ICategoryListingPage {
  kind: "found";
  aisle: CategoryAisle;
  type: CategoryType | null;
  page: number;
  totalPages: number;
  listing: ICategoryListing;
  /** The page's own path at any page number. */
  pathAt: (page: number) => string;
}

type CategoryListingResult =
  { kind: "missing" } | { kind: "moved"; path: string } | ICategoryListingPage;

// A slug, or the English id a link may carry, which then moves to the slug (owner, 2026-12-12).
function bySlugOrId<T extends CategoryType>(items: T[], param: string) {
  return (
    items.find((item) => item.slug === param) ??
    items.find((item) => item.id === param)
  );
}

/** Missing for every URL that must 404: an unknown aisle or type, a malformed page or one past the end. */
async function loadCategoryListing({
  aisle: aisleParam,
  type: typeParam,
  page: pageParam,
}: ICategoryListingParams): Promise<CategoryListingResult> {
  const page = parsePageParam(pageParam);
  if (page === null || page > LAST_CATEGORY_PAGE) return { kind: "missing" };

  const aisle = bySlugOrId(await getCategories(), aisleParam);
  if (!aisle) return { kind: "missing" };

  const type =
    typeParam === undefined ? null : bySlugOrId(aisle.types, typeParam);
  if (type === undefined) return { kind: "missing" };

  const aisleSlug = aisle.slug;
  const typeSlug = type?.slug;

  function pathAt(at: number) {
    return typeSlug
      ? typePath(aisleSlug, typeSlug, at)
      : aislePath(aisleSlug, at);
  }

  if (aisle.slug !== aisleParam || (type && type.slug !== typeParam)) {
    return { kind: "moved", path: pathAt(page) };
  }

  // Only absurd pages stop here; the counts can lag the listing after an import, so the backend decides the rest.
  const knownPages = Math.ceil((type ?? aisle).products / CATEGORY_PAGE_SIZE);
  if (!isPageInRange(page, pageGuard(knownPages))) return { kind: "missing" };

  const listing = await getCategoryProducts(aisle.id, type?.id ?? null, page);
  if (!listing) return { kind: "missing" };

  const totalPages = Math.min(
    LAST_CATEGORY_PAGE,
    Math.ceil(listing.total / CATEGORY_PAGE_SIZE),
  );
  if (!isPageInRange(page, totalPages)) return { kind: "missing" };

  return { kind: "found", aisle, type, page, totalPages, listing, pathAt };
}

/** The page to render, or a 404, or a permanent move from an English id to the Croatian slug. */
export async function categoryListingPage(
  params: ICategoryListingParams,
): Promise<ICategoryListingPage> {
  const result = await loadCategoryListing(params);

  if (result.kind === "moved") {
    permanentRedirect({ href: result.path, locale: await getLocale() });
  }
  if (result.kind !== "found") notFound();

  return result;
}
