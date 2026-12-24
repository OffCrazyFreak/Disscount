import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { findNearby } from "@/lib/offline/prices/lookup/find-nearby";

const phone = vi.hoisted(() => ({ read: vi.fn() }));

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: async () => ({ day: "2026-12-10", names: ["names"], prices: [] }),
  readPriceFile: phone.read,
}));

beforeEach(() => {
  phone.read
    .mockReset()
    .mockResolvedValue(new TextEncoder().encode("1\t12345678\tMlijeko"));
  vi.useFakeTimers();
});

afterEach(() => vi.useRealTimers());

it("answers from the phone for two weeks after the day of its prices, then not at all", async () => {
  vi.setSystemTime(new Date("2026-12-23T20:00:00Z"));
  expect(await findNearby(["12345678"])).toHaveLength(1);

  vi.setSystemTime(new Date("2026-12-25T08:00:00Z"));
  expect(await findNearby(["12345678"])).toEqual([]);
});
