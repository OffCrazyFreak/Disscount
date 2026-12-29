import type { ResolvingMetadata } from "next";
import {
  Children,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ProductJsonLd from "@/features/products/detail/components/product-json-ld";
import SimilarProducts from "@/features/products/detail/components/similar-products";
import ProductDetailsPage, {
  generateMetadata,
} from "@/app/[locale]/products/[id]/page";
import { productPlacement } from "@/app/[locale]/products/[id]/utils/product-placement";
import { getCategoryProducts } from "@/lib/api/catalog-categories/server";
import {
  getServerProduct,
  isKnownMissingProduct,
} from "@/lib/cijene-api/server/get-product";
import { categoryType } from "@/test/fixtures/category-fixtures";
import { product } from "@/test/fixtures/price-fixtures";

vi.mock("server-only", () => ({}));

vi.mock("next-intl/server", () => ({
  getLocale: async () => "hr",
  getTranslations: async () =>
    Object.assign((key: string) => key, { has: () => false }),
}));

vi.mock("@/lib/api/product-images/server", () => ({
  getVerifiedProductImages: async () => null,
  getVerifiedMainPhotoUrl: async () => null,
}));

vi.mock("@/lib/api/catalog-categories/server", () => ({
  OPTIONAL_LOOKUP_TIMEOUT_MS: 2_500,
  getCategoryProducts: vi.fn(),
}));

vi.mock("@/app/[locale]/products/[id]/utils/product-placement", () => ({
  productPlacement: vi.fn(),
}));

vi.mock("@/lib/cijene-api/server/get-product", () => ({
  getServerProduct: vi.fn(),
  isKnownMissingProduct: vi.fn(() => false),
}));

const EAN = "5449000000996";

const PROPS = {
  params: Promise.resolve({ locale: "hr", id: EAN }),
} as PageProps<"/[locale]/products/[id]">;

function similarProductsIn(page: ReactElement<{ children?: ReactNode }>) {
  return Children.toArray(page.props.children).find(
    (child): child is ReactElement<{ products: { ean: string }[] }> =>
      isValidElement(child) && child.type === SimilarProducts,
  );
}

function metadataFor() {
  return generateMetadata(
    PROPS,
    // Only a found product reads the layout metadata.
    Promise.resolve({}) as ResolvingMetadata,
  );
}

describe("product page", () => {
  beforeEach(() => {
    vi.mocked(getServerProduct).mockReset();
    vi.mocked(productPlacement).mockResolvedValue({
      key: EAN,
      aisle: { ...categoryType("dairy-eggs", "mlijecni", 2), types: [] },
      type: categoryType("milk", "mlijeko", 2),
    });
    vi.mocked(getCategoryProducts).mockResolvedValue({
      products: [
        product([], { ean: EAN, name: "Ovaj proizvod" }),
        product([], { ean: "385001", name: "Dukat mlijeko" }),
      ],
      total: 2,
    });
  });

  function found() {
    vi.mocked(getServerProduct).mockResolvedValue({
      status: "found",
      product: product([], { ean: EAN }),
      fetchedAt: 0,
    });
  }

  it("links the other products of its category", async () => {
    found();

    const page = await ProductDetailsPage(PROPS);

    expect(getCategoryProducts).toHaveBeenCalledWith(
      "dairy-eggs",
      "milk",
      1,
      2_500,
    );
    expect(
      similarProductsIn(page)?.props.products.map((item) => item.ean),
    ).toEqual(["385001"]);
  });

  it("asks for the similar products before the product has answered", async () => {
    let answer = () => {};
    vi.mocked(getServerProduct).mockReturnValue(
      new Promise((resolve) => {
        answer = () =>
          resolve({
            status: "found",
            product: product([], { ean: EAN }),
            fetchedAt: 0,
          });
      }),
    );

    const page = ProductDetailsPage(PROPS);
    await vi.waitFor(() => expect(getCategoryProducts).toHaveBeenCalled());
    answer();

    expect(similarProductsIn(await page)).toBeDefined();
  });

  it("asks for nothing around a product known to be missing", async () => {
    vi.mocked(getServerProduct).mockResolvedValue({ status: "missing" });
    vi.mocked(isKnownMissingProduct).mockReturnValue(true);

    await expect(ProductDetailsPage(PROPS)).rejects.toThrow();

    expect(productPlacement).not.toHaveBeenCalled();
  });

  it("looks up the product's own barcode when the address writes it differently", async () => {
    vi.mocked(getServerProduct).mockResolvedValue({
      status: "found",
      product: product([], { ean: "385002" }),
      fetchedAt: 0,
    });

    await ProductDetailsPage(PROPS);

    expect(productPlacement).toHaveBeenLastCalledWith("385002");
  });

  it("leaves out the main product when the page is a linked barcode's", async () => {
    found();
    vi.mocked(productPlacement).mockResolvedValue({
      key: "385001",
      aisle: { ...categoryType("dairy-eggs", "mlijecni", 2), types: [] },
      type: categoryType("milk", "mlijeko", 2),
    });

    const page = await ProductDetailsPage(PROPS);

    expect(
      similarProductsIn(page)?.props.products.map((item) => item.ean),
    ).toEqual([EAN]);
  });

  it("shows no similar products for a product without a category", async () => {
    found();
    vi.mocked(productPlacement).mockResolvedValue(null);

    const page = await ProductDetailsPage(PROPS);

    expect(getCategoryProducts).not.toHaveBeenCalled();
    expect(similarProductsIn(page)).toBeUndefined();
  });

  it("still renders when the category products cannot be read", async () => {
    found();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(getCategoryProducts).mockRejectedValue(new Error("503"));

    expect(similarProductsIn(await ProductDetailsPage(PROPS))).toBeUndefined();
  });

  it("keeps a product no store offers open but out of the index", async () => {
    found();

    const metadata = await metadataFor();

    expect(metadata.title).toEqual({ absolute: "meta.notOfferedTitle" });
    expect(metadata.robots).toMatchObject({ index: false });

    const page = await ProductDetailsPage(PROPS);
    const hasJsonLd = Children.toArray(page.props.children).some(
      (child) => isValidElement(child) && child.type === ProductJsonLd,
    );
    expect(hasJsonLd).toBe(false);
  });

  it("throws while upstream is down, so the page answers with a 5xx", async () => {
    vi.mocked(getServerProduct).mockResolvedValue({ status: "unavailable" });

    await expect(ProductDetailsPage(PROPS)).rejects.toThrow(EAN);
  });

  it("leaves robots alone while upstream is down", async () => {
    vi.mocked(getServerProduct).mockResolvedValue({ status: "unavailable" });

    const metadata = await metadataFor();

    expect(metadata.robots).toBeUndefined();
  });

  it("clears the layout's self canonical while upstream is down", async () => {
    vi.mocked(getServerProduct).mockResolvedValue({ status: "unavailable" });

    // Next replaces alternates whole, so this null wins over the layout's canonical "./".
    expect((await metadataFor()).alternates).toEqual({ canonical: null });
  });
});
