import { describe, expect, it } from "vitest";
import { PRODUCT_SITEMAP_IDS, productSitemapId } from "@/utils/product-sitemap";

const MAX_URLS_PER_SITEMAP_FILE = 50_000;

function countPerFile(products: number): Map<number, number> {
  const counts = new Map<number, number>();

  for (let i = 0; i < products; i += 1) {
    const id = productSitemapId(String(3850000000000 + i * 7));
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return counts;
}

describe("productSitemapId", () => {
  it("always files an EAN under the same sitemap", () => {
    expect(productSitemapId("5449000000996")).toBe(
      productSitemapId("5449000000996"),
    );
  });

  it("spreads EANs over every file", () => {
    const counts = countPerFile(20_000);

    expect([...counts.keys()].sort((a, b) => a - b)).toEqual(
      PRODUCT_SITEMAP_IDS,
    );

    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(700);
      expect(count).toBeLessThan(1_300);
    }
  });

  it("keeps every file under the protocol limit as the catalogue grows", () => {
    const counts = countPerFile(800_000);

    expect(Math.max(...counts.values())).toBeLessThanOrEqual(
      MAX_URLS_PER_SITEMAP_FILE,
    );
  });
});
