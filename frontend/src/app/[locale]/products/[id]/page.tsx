import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { HydrationBoundary } from "@tanstack/react-query";
import { getLocale, getTranslations } from "next-intl/server";
import ProductDetailClient from "@/features/products/detail/components/product-detail-client";
import ProductJsonLd from "@/features/products/detail/components/product-json-ld";
import { productBreadcrumbSteps } from "@/app/[locale]/products/[id]/utils/product-breadcrumbs";
import {
  aisleName,
  typeName,
} from "@/app/[locale]/categories/utils/category-names";
import PageBreadcrumbs from "@/components/custom/common/display/page-breadcrumbs";
import SimilarProducts from "@/features/products/detail/components/similar-products";
import { similarProducts } from "@/app/[locale]/products/[id]/utils/similar-products";
import {
  productPlacement,
  type IProductPlacement,
} from "@/app/[locale]/products/[id]/utils/product-placement";
import {
  OPTIONAL_LOOKUP_TIMEOUT_MS,
  getCategoryProducts,
} from "@/lib/api/catalog-categories/server";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { productMetadata } from "@/app/[locale]/products/[id]/utils/product-metadata";
import {
  getVerifiedMainPhotoUrl,
  getVerifiedProductImages,
} from "@/lib/api/product-images/server";
import { productCacheState } from "@/app/[locale]/products/[id]/utils/product-cache-state";
import { getServerProduct } from "@/lib/cijene-api/server/get-product";
import { getServerProductPrices } from "@/lib/cijene-api/server/get-product-prices";
import { formatPrice } from "@/utils/price/price";
import { getMinPrice } from "@/utils/price/product-price-utils";
import { productPageUrl } from "@/utils/links/product-links";
import { decodeProductId } from "@/utils/links/product-id";
import { zagrebClock } from "@/lib/store-hours/zagreb-clock";

export async function generateMetadata(
  props: PageProps<"/[locale]/products/[id]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const id = decodeProductId((await props.params).id);
  const locale = await getLocale();
  const t = await getTranslations("productDetail");
  const result = await getServerProduct(id);

  if (result.status === "missing") {
    return {
      title: t("notFound.title"),
      robots: { index: false, follow: false },
    };
  }

  // The page answers an outage with a 5xx, so this title only names the error page's tab.
  if (result.status === "unavailable") {
    return {
      title: t("meta.title"),
      // Next merges metadata shallowly, so leaving alternates out would keep the layout's self canonical.
      alternates: { canonical: null },
    };
  }

  const { product } = result;
  const name = product.name || product.ean;
  const lowPrice = getMinPrice(product);
  const isOffered = lowPrice !== null;
  // A replaced barcode's page points search engines and share cards at the main key, as both show the same prices.
  const mainEan = product.canonical_ean ?? product.ean;

  // Upstream strips leading zeros, so its EAN is the one canonical form of the URL.
  return productMetadata({
    ean: mainEan,
    locale,
    title: t(isOffered ? "meta.productTitle" : "meta.notOfferedTitle", {
      name,
    }),
    description: isOffered
      ? t("meta.productDescription", {
          name,
          chains: product.chains.length,
          price: formatPrice(lowPrice, locale),
        })
      : t("meta.notOfferedDescription", { name }),
    isOffered,
    photoUrl: await getVerifiedMainPhotoUrl(mainEan),
    parent: await parent,
  });
}

/** The first page of the product's type, sold in most chains first. */
async function categoryNeighbours(
  placement: IProductPlacement | null,
): Promise<ProductResponse[]> {
  if (!placement) return [];

  try {
    const listing = await getCategoryProducts(
      placement.aisle.id,
      placement.type.id,
      1,
      OPTIONAL_LOOKUP_TIMEOUT_MS,
    );

    return listing?.products ?? [];
  } catch (error) {
    console.warn("[catalog] similar products lookup failed", error);

    return [];
  }
}

export default async function ProductDetailsPage(
  props: PageProps<"/[locale]/products/[id]">,
) {
  // The client keeps the raw segment it always had; only server lookups and URLs decode it.
  const { id: rawId } = await props.params;
  const ean = decodeProductId(rawId);
  // Read once here, so the server HTML and the hydrating client agree on "today" even across midnight.
  const today = zagrebClock(new Date()).date;
  const result = await getServerProduct(ean);

  // No loading.tsx sits above this page, so nothing has streamed yet and the 404 status holds.
  if (result.status === "missing") notFound();

  // Crawlers read a 5xx as temporary and retry, while a 200 shell or a noindex could drop a real product.
  if (result.status === "unavailable") {
    throw new Error(`Price API unavailable for product ${ean}`);
  }

  const { product } = result;
  const locale = await getLocale();
  // Awaited rather than streamed, so crawlers without JavaScript find the product, its photo and its prices in <main>.
  const [photos, prices, photoUrl, placement] = await Promise.all([
    getVerifiedProductImages(product.ean),
    getServerProductPrices(ean),
    getVerifiedMainPhotoUrl(product.ean),
    productPlacement(product.ean),
  ]);
  const similar = similarProducts(
    await categoryNeighbours(placement),
    placement?.key ?? product.ean,
  );

  const [t, tAisles, tShell, tProduct] = await Promise.all([
    getTranslations("categories"),
    getTranslations("aisles"),
    getTranslations("shell"),
    getTranslations("productDetail"),
  ]);
  const breadcrumbSteps = productBreadcrumbSteps({
    ean: product.ean,
    productName: product.name || product.ean,
    homeLabel: t("breadcrumbs.home"),
    productsLabel: tShell("nav.products"),
    category: placement && {
      aisle: {
        slug: placement.aisle.slug,
        name: aisleName(tAisles, placement.aisle, locale),
      },
      type: {
        slug: placement.type.slug,
        name: typeName(t, placement.type, locale),
      },
    },
  });
  const similarHeading = tProduct("similarProducts.heading");

  return (
    <div className="space-y-4">
      <PageBreadcrumbs
        label={t("breadcrumbs.label")}
        steps={breadcrumbSteps}
        locale={locale}
      />

      {product.chains.length > 0 && (
        <ProductJsonLd
          product={product}
          url={productPageUrl(product.canonical_ean ?? product.ean, locale)}
          image={photoUrl}
        />
      )}

      <HydrationBoundary
        state={productCacheState(
          rawId,
          { data: product, fetchedAt: result.fetchedAt },
          prices,
          photos,
        )}
      >
        <ProductDetailClient ean={rawId} today={today} />
      </HydrationBoundary>

      {similar.length > 0 && (
        <SimilarProducts heading={similarHeading} products={similar} />
      )}
    </div>
  );
}
