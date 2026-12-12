import type { Metadata, ResolvedMetadata } from "next";
import { size } from "@/lib/og/render-og";
import {
  PRODUCT_CARD_CONTENT_TYPE,
  productShareImagePath,
} from "@/lib/og/product-share-image";
import { X_HANDLE } from "@/constants/site/social";
import {
  DEFAULT_LOCALE,
  OPEN_GRAPH_LOCALES,
  type AppLocale,
} from "@/i18n/locales";
import { isIndexableOrigin } from "@/utils/indexing";
import { productPageUrl } from "@/utils/links/product-links";
import { appUrl, clientEnv } from "@/lib/env";

interface IProductMetadataInput {
  ean: string;
  locale: AppLocale;
  title: string;
  description: string;
  photoUrl: string | null;
  /** Whether any store sells it now. */
  isOffered: boolean;
  /** The layout's resolved metadata, whose file-based brand image a page-level openGraph would drop */
  parent: Pick<ResolvedMetadata, "openGraph" | "twitter">;
}

export function productMetadata({
  ean,
  locale,
  title,
  description,
  photoUrl,
  isOffered,
  parent,
}: IProductMetadataInput): Metadata {
  const url = productPageUrl(ean, locale);
  // The raw square photo is shown small by Meta and cropped by X, so shares get a 1200x630 card.
  const photo = photoUrl
    ? [
        {
          url: `${appUrl()}${productShareImagePath(ean, photoUrl)}`,
          ...size,
          type: PRODUCT_CARD_CONTENT_TYPE,
          alt: title,
        },
      ]
    : null;

  return {
    // The layout template would prepend "PingAI - " to a product name.
    title: { absolute: title },
    description,
    // No hreflang: only the Croatian page is indexed, and Google ignores a set whose other members are noindex.
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: OPEN_GRAPH_LOCALES[locale],
      siteName: "PingAI",
      url,
      title,
      description,
      images: photo ?? parent.openGraph?.images,
    },
    twitter: {
      card: "summary_large_image",
      site: X_HANDLE,
      creator: X_HANDLE,
      title,
      description,
      images: photo ?? parent.twitter?.images,
    },
    ...productRobots(locale, isOffered),
  };
}

/** Translations read as thin duplicates and an unsold product has no prices to compare, so neither is indexed. */
function productRobots(locale: AppLocale, isOffered: boolean): Metadata {
  if (locale === DEFAULT_LOCALE && isOffered) return {};

  return {
    robots: {
      index: false,
      follow: isIndexableOrigin(clientEnv.NEXT_PUBLIC_APP_URL),
    },
  };
}
