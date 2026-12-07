import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import {
  canonicalProductId,
  isSameProduct,
  isWellFormedProductId,
} from "@/utils/links/product-id";

describe("isWellFormedProductId", () => {
  it.each([
    "5449000000996",
    "12345670",
    "00012345678905",
    "123456789012345",
    // In-store code with a check digit that does not add up, priced by a real chain.
    "2831201000000",
    "spar:385864",
    "djelo_vodice:012474",
    "trgovina-krk:123",
  ])("accepts %s", (id) => {
    expect(isWellFormedProductId(id)).toBe(true);
  });

  it.each(["abc", "1234567", "spar:", ":123", "a b:1", ""])(
    "rejects %s",
    (id) => {
      expect(isWellFormedProductId(id)).toBe(false);
    },
  );
});

// The same examples as the backend's CanonicalBarcodeTest, so the two ports cannot drift apart unnoticed.
describe("canonicalProductId", () => {
  it.each([
    ["0000054490970", "54490970"],
    ["0012345678905", "12345678905"],
    ["00012345678905", "12345678905"],
    [" 0012345678905 ", "12345678905"],
    ["024000011859", "24000011859"],
    ["022796976024", "22796976024"],
    ["10012345678902", "10012345678902"],
    ["0020000000000", "20000000000"],
    ["3856021300547", "3856021300547"],
  ])("strips %s to %s", (id, canonical) => {
    expect(canonicalProductId(id)).toBe(canonical);
    expect(canonicalProductId(canonical)).toBe(canonical);
  });

  it.each([
    "0212345678901",
    "0412345678903",
    "2012345678901",
    "2912345678906",
    "212345678901",
    "02345673",
    "20123956",
    "00012345",
    "02012345678901",
    "konzum:0012345678905",
    "konzum:0012345",
    "1234567",
    "0012345",
    "0012a45678905",
    "00000000",
    "٠٠١٢٣٤٥٦٧٨٩٠٥",
  ])("leaves %s as sent", (id) => {
    expect(canonicalProductId(id)).toBe(id);
  });
});

describe("isSameProduct", () => {
  it("matches a padded and a bare spelling of one product", () => {
    expect(isSameProduct("0012345678905", "12345678905")).toBe(true);
  });

  it("keeps two paddings of an in-store code apart, as the backend does", () => {
    expect(isSameProduct("02345673", "002345673")).toBe(false);
  });

  it("matches nothing when either side is missing", () => {
    expect(isSameProduct(null, "12345678905")).toBe(false);
    expect(isSameProduct("12345678905", undefined)).toBe(false);
  });
});

// The same cases the backend and the price worker check, so the three spellings cannot drift apart.
describe("canonicalProductId against the shared barcode cases", () => {
  const { canonical } = JSON.parse(
    readFileSync(
      new URL("../../../../contracts/barcode-vectors.json", import.meta.url),
      "utf8",
    ),
  ) as { canonical: [string, string][] };

  it.each(canonical)("%s becomes %s", (sent, expected) => {
    expect(canonicalProductId(sent)).toBe(expected);
  });
});
