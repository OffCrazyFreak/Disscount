import { describe, expect, it } from "vitest";

import { NameIndex } from "@/lib/offline/prices/lookup/name-index";

const LINES = [
  "12\t38500001\tMlijeko\tDukat\t1\tl",
  "-7\t385000012\tKruh",
  "0\t9000\t\t385000012",
  "4000\tkonzum:1\tČokolada\t\t100\tg",
];

const index = new NameIndex(new TextEncoder().encode(LINES.join("\n")));

describe("a names file", () => {
  it("finds a product by its barcode or chain code", () => {
    expect(index.find("38500001")).toEqual({
      id: 12,
      key: "38500001",
      name: "Mlijeko",
      brand: "Dukat",
      amount: "1",
      unit: "l",
    });
    expect(index.find("konzum:1")).toMatchObject({
      id: 4005,
      name: "Čokolada",
      brand: null,
    });
  });

  it("finds a product by its other barcode", () => {
    expect(index.find("9000")).toMatchObject({ id: 5, key: "385000012" });
  });

  it("finds nothing for a part of a barcode or an unknown one", () => {
    expect(index.find("3850000")).toBeNull();
    expect(index.find("3850000123")).toBeNull();
    expect(new NameIndex(new Uint8Array()).find("1")).toBeNull();
  });
});
