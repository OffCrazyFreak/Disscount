import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { canonicalBarcode, productKey } from "./product-key.js";

const { canonical } = JSON.parse(
  readFileSync(
    new URL("../../../contracts/barcode-vectors.json", import.meta.url),
    "utf8",
  ),
) as { canonical: [string, string][] };

describe("canonicalBarcode against the shared barcode cases", () => {
  it.each(canonical)("%s becomes %s", (sent, expected) => {
    expect(canonicalBarcode(sent)).toBe(expected);
  });
});

describe("productKey", () => {
  it("uses the canonical barcode when there is one", () => {
    expect(productKey("konzum", "01310113", "0003856021300547")).toBe(
      "3856021300547",
    );
  });

  it("falls back to the chain and its own code without a usable barcode", () => {
    expect(productKey("lidl", "123", "")).toBe("lidl:123");
    expect(productKey("lidl", "123", "1234567")).toBe("lidl:123");
    expect(productKey("lidl", "123", "A101202")).toBe("lidl:123");
  });

  it("gives in-store numbers and placeholder barcodes the chain's own code", () => {
    expect(productKey("konzum", "77", "2012345678901")).toBe("konzum:77");
    expect(productKey("konzum", "77", "0212345678901")).toBe("konzum:77");
    expect(productKey("konzum", "77", "20123956")).toBe("konzum:77");
    expect(productKey("konzum", "77", "02012345678901")).toBe("konzum:77");
    expect(productKey("konzum", "77", "9999999999994")).toBe("konzum:77");
    expect(productKey("konzum", "77", "09999999999994")).toBe("konzum:77");
    expect(productKey("konzum", "77", "412345678905")).toBe("konzum:77");
    expect(productKey("konzum", "77", "00000000")).toBe("konzum:77");
    expect(productKey("konzum", "77", "024000011859")).toBe("24000011859");
  });

  it("keeps a barcode that is already a chain code", () => {
    expect(productKey("spar", "9", "spar:385864")).toBe("spar:385864");
  });

  it("turns slashes and spaces in a chain's own code into one dash each run, so a link can carry the key", () => {
    expect(productKey("branka", "3544/341200", null)).toBe(
      "branka:3544-341200",
    );
    expect(productKey("zoocity", " Hunter oprsnica  M / L ", "")).toBe(
      "zoocity:Hunter-oprsnica-M-L",
    );
    expect(productKey("ribola", "7", "ribola: 112851")).toBe("ribola:112851");
  });

  it("refuses a key longer than the column allows", () => {
    expect(productKey("x", "1".repeat(60), null)).toBeNull();
  });
});

it("keeps Boso beer off the shared dog food barcode", () => {
  expect(productKey("boso", "001608", "04003024001608")).toBe("3850131001608");
  expect(productKey("ktc", "001608", "4003024001608")).toBe("4003024001608");
  expect(productKey("boso", "001608", "3856020236410")).toBe("3856020236410");
});
