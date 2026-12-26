import { describe, expect, it } from "vitest";

import {
  buildChartConfig,
  buildChartData,
} from "@/features/shopping-lists/detail/utils/price-history/price-history-chart-data";
import { UNSET_ITEM_FIELDS } from "@/test/backend/unset-item-fields";

describe("buildChartData", () => {
  it("averages the selected chains per product and day, in date order", () => {
    expect(
      buildChartData(
        {
          "1": [
            {
              date: "2026-11-04",
              chains: {
                konzum: { price: 1.3, stores: 2 },
                spar: { price: 1.5, stores: 1 },
              },
            },
            {
              date: "2026-11-03",
              chains: { konzum: { price: 1.2, stores: 2 } },
            },
          ],
        },
        ["1"],
        ["konzum", "lidl"],
      ),
    ).toEqual([
      { date: "2026-11-03", "1": 1.2 },
      { date: "2026-11-04", "1": 1.3 },
    ]);
  });
});

describe("buildChartConfig", () => {
  it("labels only items that have price history", () => {
    const base = {
      ...UNSET_ITEM_FIELDS,
      shoppingListId: "list",
      amount: 1,
      isChecked: false,
      createdAt: "2026-11-02T10:00:00",
    };

    expect(
      buildChartConfig([
        { ...base, id: "a", ean: "1", name: "Mlijeko", brand: "Dukat" },
        { ...base, id: "b", ean: null, name: "Staklenke" },
      ]),
    ).toEqual({ "1": { label: "Dukat Mlijeko" } });
  });
});
