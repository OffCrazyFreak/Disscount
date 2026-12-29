import { appUrl } from "@/lib/env";

/** Fixed so the index names every file without the backend; add files before one nears 50,000 URLs. */
export const PRODUCT_SITEMAP_IDS = Array.from({ length: 20 }, (_, id) => id);

/** Hashing keeps each EAN in the same file from one daily import to the next. */
export function productSitemapId(ean: string): number {
  let hash = 0;

  for (const char of ean) {
    hash = (hash * 31 + char.charCodeAt(0)) % 1_000_003;
  }

  return hash % PRODUCT_SITEMAP_IDS.length;
}

export function productSitemapUrls(): string[] {
  return PRODUCT_SITEMAP_IDS.map(
    (id) => `${appUrl()}/products/sitemap/${id}.xml`,
  );
}
