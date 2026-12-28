import { expect, it } from "vitest";

import { searchSpelling } from "@/lib/cijene-api/utils/search-spelling";

it.each([
  ["Šećer", "secer"],
  [" Coca-Cola  ", "coca cola"],
  ["Mlijeko 2,8%", "mlijeko 2 8"],
  ["ĐUMBIR", "dumbir"],
  ["3850108058871", "3850108058871"],
])("asks %s as %s", (typed, asked) => {
  expect(searchSpelling(typed)).toBe(asked);
});

it.each(["konzum:12A", "Süß", "Curaçao", "%"])("asks %s as typed", (typed) => {
  expect(searchSpelling(typed)).toBe(typed);
});
