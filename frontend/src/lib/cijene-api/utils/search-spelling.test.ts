import { expect, it } from "vitest";

import { searchSpelling } from "@/lib/cijene-api/utils/search-spelling";

it.each([
  ["Šećer", "secer"],
  [" Coca-Cola  ", "coca cola"],
  ["Mlijeko 2,8%", "Mlijeko 2,8%"],
  ["pelene 4+", "pelene 4+"],
  ["voda 1.25L", "voda 1.25L"],
  ["ĐUMBIR", "dumbir"],
  ["3850108058871", "3850108058871"],
])("asks %s as %s", (typed, asked) => {
  expect(searchSpelling(typed)).toBe(asked);
});

it.each(["ART-1500ML", "A/500g", "konzum:12A", "Süß", "Curaçao", "%"])(
  "asks %s as typed",
  (typed) => {
    expect(searchSpelling(typed)).toBe(typed);
  },
);

it("limits the original text before collapsing spaces", () => {
  expect(searchSpelling("mlijeko".padEnd(100) + "kava")).toBe("mlijeko");
});

it("keeps punctuation that prevents a barcode lookup", () => {
  expect(searchSpelling("#0003850000000003")).toBe("#0003850000000003");
});
