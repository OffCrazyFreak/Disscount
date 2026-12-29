import { beforeEach, describe, expect, it, vi } from "vitest";

import AislePage, {
  generateMetadata,
} from "@/app/[locale]/categories/[slug]/page";
import TypePage from "@/app/[locale]/categories/[slug]/[type]/page";
import {
  getCategories,
  getCategoryProducts,
} from "@/lib/api/catalog-categories/server";
import { appUrl } from "@/lib/env";
import {
  categoryAisles,
  categoryType,
} from "@/test/fixtures/category-fixtures";

vi.mock("server-only", () => ({}));

const locale = vi.hoisted(() => ({ current: "hr" }));

vi.mock("next-intl/server", () => ({
  getLocale: async () => locale.current,
  getTranslations: async () =>
    Object.assign((key: string) => key, { has: () => false }),
}));

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("@/i18n/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/i18n/navigation")>()),
  permanentRedirect: ({ href }: { href: string }) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  },
}));

vi.mock("@/lib/api/catalog-categories/server", () => ({
  CATEGORY_PAGE_SIZE: 24,
  getCategories: vi.fn(),
  getCategoryProducts: vi.fn(),
}));

function props(slug: string, page?: string) {
  return {
    params: Promise.resolve({ locale: locale.current, slug }),
    searchParams: Promise.resolve(page === undefined ? {} : { page }),
  } as PageProps<"/[locale]/categories/[slug]">;
}

function typeProps(slug: string, type: string) {
  return {
    params: Promise.resolve({ locale: locale.current, slug, type }),
    searchParams: Promise.resolve({}),
  } as PageProps<"/[locale]/categories/[slug]/[type]">;
}

// The layout resolves no share image in these tests.
const parent = Promise.resolve({ openGraph: null, twitter: null }) as never;

describe("aisle and type pages", () => {
  beforeEach(() => {
    locale.current = "hr";
    vi.mocked(getCategories).mockResolvedValue(categoryAisles());
    vi.mocked(getCategoryProducts).mockResolvedValue({
      products: [],
      total: 30,
    });
  });

  it("canonicalises a later page to itself and keeps an aisle with products indexable", async () => {
    const metadata = await generateMetadata(
      props("pekarski-proizvodi", "2"),
      parent,
    );

    expect(metadata.alternates?.canonical).toBe(
      `${appUrl()}/categories/pekarski-proizvodi?page=2`,
    );
    expect(metadata.robots).toBeUndefined();
  });

  it("keeps translated pages out of the index under the Croatian slug", async () => {
    locale.current = "en";

    const metadata = await generateMetadata(
      props("pekarski-proizvodi"),
      parent,
    );

    expect(metadata.alternates?.canonical).toBe(
      `${appUrl()}/en/categories/pekarski-proizvodi`,
    );
    expect(metadata.robots).toMatchObject({ index: false });
  });

  it("keeps an empty aisle out of the index", async () => {
    vi.mocked(getCategoryProducts).mockResolvedValue({
      products: [],
      total: 0,
    });

    const metadata = await generateMetadata(props("smrznuto"), parent);

    expect(metadata.robots).toMatchObject({ index: false });
  });

  it("indexes an aisle whose listing has products while the tree's count still says none", async () => {
    const metadata = await generateMetadata(props("smrznuto"), parent);

    expect(metadata.robots).toBeUndefined();
  });

  it("moves an English id to the Croatian slug for good, keeping the page", async () => {
    await expect(AislePage(props("bakery", "2"))).rejects.toThrow(
      "NEXT_REDIRECT /categories/pekarski-proizvodi?page=2",
    );
    await expect(
      TypePage(typeProps("pekarski-proizvodi", "bread")),
    ).rejects.toThrow("NEXT_REDIRECT /categories/pekarski-proizvodi/kruh");
  });

  it("lists a type within its aisle", async () => {
    await TypePage(typeProps("pekarski-proizvodi", "kruh"));

    expect(getCategoryProducts).toHaveBeenCalledWith("bakery", "bread", 1);
  });

  it.each([
    ["an unknown aisle", "nope", undefined],
    ["page 0", "pekarski-proizvodi", "0"],
    ["a page past the end", "pekarski-proizvodi", "3"],
  ])("answers 404 for %s", async (_, slug, page) => {
    await expect(AislePage(props(slug, page))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("answers 404 for a type outside the aisle", async () => {
    await expect(TypePage(typeProps("smrznuto", "kruh"))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });

  it("does not link or request pages beyond the price API limit", async () => {
    vi.mocked(getCategories).mockResolvedValue([
      { ...categoryType("bakery", "pekarski-proizvodi", 60025), types: [] },
    ]);
    vi.mocked(getCategoryProducts).mockResolvedValue({
      products: [],
      total: 60025,
    });
    const page = await AislePage(props("pekarski-proizvodi", "2501"));
    expect(page.props.listing.totalPages).toBe(2501);
    vi.mocked(getCategoryProducts).mockClear();
    await expect(
      AislePage(props("pekarski-proizvodi", "2502")),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(getCategoryProducts).not.toHaveBeenCalled();
  });

  it("asks the backend for no page far past the product count", async () => {
    vi.mocked(getCategoryProducts).mockClear();

    await expect(AislePage(props("pekarski-proizvodi", "5"))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(getCategoryProducts).not.toHaveBeenCalled();
  });

  it("lets the backend decide a page just past a count that may lag an import", async () => {
    vi.mocked(getCategoryProducts).mockClear();

    await expect(AislePage(props("pekarski-proizvodi", "3"))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(getCategoryProducts).toHaveBeenCalledWith("bakery", null, 3);
  });

  it("still answers 404 when the backend has fewer pages than the count says", async () => {
    vi.mocked(getCategories).mockResolvedValue([
      { ...categoryType("bakery", "pekarski-proizvodi", 200), types: [] },
    ]);

    await expect(AislePage(props("pekarski-proizvodi", "3"))).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
  });
});
