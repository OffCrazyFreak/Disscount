import { describe, expect, it, vi } from "vitest";

import sitemap from "@/app/categories/sitemap";
import { getCategories } from "@/lib/api/catalog-categories/server";
import { appUrl } from "@/lib/env";
import { categoryAisles } from "@/test/fixtures/category-fixtures";

vi.mock("server-only", () => ({}));

vi.mock("next/server", () => ({ connection: async () => {} }));

vi.mock("@/lib/api/catalog-categories/server", () => ({
  getCategories: vi.fn(),
}));

describe("category sitemap", () => {
  it("lists the index and the aisles and types with products, in Croatian only", async () => {
    vi.mocked(getCategories).mockResolvedValue(categoryAisles());

    expect(await sitemap()).toEqual([
      { url: `${appUrl()}/categories` },
      { url: `${appUrl()}/categories/pekarski-proizvodi` },
      { url: `${appUrl()}/categories/pekarski-proizvodi/kruh` },
    ]);
  });
});
