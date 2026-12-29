import { describe, expect, it } from "vitest";

import { WatchType } from "@/lib/api";
import { watchlistFormSchema } from "@/features/products/typings/watchlist-form";

function problemOf(absoluteValue: string, avgPrice: number) {
  const result = watchlistFormSchema(avgPrice).safeParse({
    watchType: WatchType.absolute,
    percentageValue: "",
    absoluteValue,
  });

  return result.error?.issues[0].message ?? null;
}

describe("watchlistFormSchema", () => {
  it.each([
    ["more than the price", "3.12"],
    ["the whole price", "2.99"],
    ["the whole price, when the average is a hair above", "2.99", 2.9900000004],
    ["more than a very cheap product", "5", 0.08],
  ])("refuses a saving of %s", (_, value, avgPrice = 2.99) => {
    expect(problemOf(value, avgPrice)).toBe(
      "products.validation.savingOverPrice",
    );
  });

  it("still names the range outside it", () => {
    expect(problemOf("1000", 2.99)).toBe("products.validation.absoluteRange");
    expect(problemOf("0.05", 2.99)).toBe("products.validation.absoluteRange");
  });

  it.each([
    ["under the price", "2.98", 2.99],
    ["under an average between two cents", "2.99", 2.994],
    ["with no price to compare with", "3.12", 0],
    ["of the least amount on a cheaper product", "0.1", 0.08],
  ])("takes a saving %s", (_, value, avgPrice) => {
    expect(problemOf(value, avgPrice)).toBeNull();
  });

  it("does not hold a percentage to the price", () => {
    const result = watchlistFormSchema(2.99).safeParse({
      watchType: WatchType.percentage,
      percentageValue: "30",
      absoluteValue: "3.12",
    });

    expect(result.success).toBe(true);
  });
});
