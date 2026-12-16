import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import aisles from "@/i18n/messages/hr/aisles.json";
import { DEFAULT_AISLE_ORDER, walkOrder } from "@/lib/aisles/aisle-order";

const taxonomy = JSON.parse(
  readFileSync(
    join(process.cwd(), "..", "worker", "src", "catalogue", "taxonomy-v3.json"),
    "utf8",
  ),
) as { aisles: { id: string }[] };

describe("DEFAULT_AISLE_ORDER", () => {
  it("names every aisle of the worker's taxonomy once, each with a translated name", () => {
    const ids = taxonomy.aisles.map((aisle) => aisle.id);

    expect([...DEFAULT_AISLE_ORDER].sort()).toEqual([...ids].sort());
    expect(new Set(DEFAULT_AISLE_ORDER).size).toBe(DEFAULT_AISLE_ORDER.length);
    expect(Object.keys(aisles).sort()).toEqual([...ids].sort());
  });

  it("walks the chilled and frozen aisles last among the food", () => {
    expect(DEFAULT_AISLE_ORDER.indexOf("frozen")).toBe(
      DEFAULT_AISLE_ORDER.indexOf("pets") - 1,
    );
    expect(DEFAULT_AISLE_ORDER[0]).toBe("fruit-vegetables");
  });
});

describe("walkOrder", () => {
  it("is the default order for a list nobody reordered", () => {
    expect(walkOrder(null)).toEqual(DEFAULT_AISLE_ORDER);
  });

  it("keeps a saved order, drops unknown ids and repeats, and appends the aisles it lacks", () => {
    const order = walkOrder(["frozen", "gone-aisle", "bakery", "frozen"]);

    expect(order.slice(0, 3)).toEqual(["frozen", "bakery", "fruit-vegetables"]);
    expect(order).toHaveLength(DEFAULT_AISLE_ORDER.length);
  });
});
