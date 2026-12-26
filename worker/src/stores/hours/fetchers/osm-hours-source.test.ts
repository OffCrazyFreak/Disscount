import { describe, expect, it, vi } from "vitest";

import { fetchOsmShops } from "./osm-hours-source.js";

const shop = (id: number, brand: string) => ({
  type: "node",
  id,
  lat: 45.8,
  lon: 16,
  tags: { brand, opening_hours: "Mo-Sa 09:00-20:00" },
});

vi.mock("../../http.js", () => ({
  delay: vi.fn(),
  fetchJson: vi.fn(async () => ({
    elements: [shop(1, "Müller"), shop(2, "BIPA"), shop(3, "Pet Centar")],
  })),
}));

describe("fetchOsmShops", () => {
  it("matches brands to the chains that trade under them", async () => {
    const shops = await fetchOsmShops(new AbortController().signal);

    expect(shops.map((found) => found.chain)).toEqual([
      "mueller",
      "bipa",
      "petcentar",
    ]);
  });
});
