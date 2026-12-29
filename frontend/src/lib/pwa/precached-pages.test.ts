import { describe, expect, it } from "vitest";

import {
  SAVED_PRODUCT_PAGE,
  SAVED_SEARCH_PAGE,
  storedPageUrls,
  storedPageFor,
} from "@/lib/pwa/precached-pages";

describe("storedPageFor", () => {
  it.each([
    ["/digital-cards", "/digital-cards"],
    ["/shopping-lists", "/shopping-lists"],
    [
      "/shopping-lists/5b0e6c1a-7d2f-4e8a-9c3b-1f4d6a8e2c70",
      "/shopping-lists/saved",
    ],
    ["/watchlist/", "/watchlist"],
  ])("serves %s offline from %s", (pathname, stored) => {
    expect(storedPageFor(pathname)?.path).toBe(stored);
  });

  it.each(["/", "/products", "/shopping-lists/a/b", "/spending"])(
    "leaves %s to the offline page",
    (pathname) => {
      expect(storedPageFor(pathname)).toBeUndefined();
    },
  );
});

describe("storedPageUrls", () => {
  it("stores the landing page under the bare language address", () => {
    expect(storedPageUrls("")[0]).toBe("/");
    expect(storedPageUrls("/en")[0]).toBe("/en");
  });

  it("prefixes every stored page with its language", () => {
    expect(storedPageUrls("/de")).toContain("/de/shopping-lists/saved");
  });
});

describe("SAVED_PRODUCT_PAGE", () => {
  it("stands in for product addresses only", () => {
    expect(SAVED_PRODUCT_PAGE.serves.test("/products/3850104051029")).toBe(
      true,
    );
    expect(SAVED_PRODUCT_PAGE.serves.test("/products")).toBe(false);
    expect(storedPageFor("/products/3850104051029")).toBeUndefined();
  });

  it("is precached in every language", () => {
    expect(storedPageUrls("/sl")).toContain("/sl/products/saved");
    expect(storedPageUrls("/it")).toContain("/it/map");
  });
});

describe("SAVED_SEARCH_PAGE", () => {
  it("stands in for the search address and is precached", () => {
    expect(SAVED_SEARCH_PAGE.serves.test("/products")).toBe(true);
    expect(SAVED_SEARCH_PAGE.serves.test("/products/3850104051029")).toBe(
      false,
    );
    expect(storedPageUrls("/en")).toContain("/en/products/search-saved");
  });
});
