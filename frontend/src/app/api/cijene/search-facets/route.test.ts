import { http, HttpResponse } from "msw";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({
  limitByIp: async () => null,
}));

const { GET } = await import("@/app/api/cijene/search-facets/route");

function ask(query: string) {
  return GET(
    new NextRequest(
      `http://localhost:3000/api/cijene/search-facets?q=mlijeko&${query}`,
    ),
  );
}

describe("GET /api/cijene/search-facets", () => {
  it("splits aisles from types, keeps a comma inside a brand and names the answer", async () => {
    let asked: URLSearchParams | undefined;
    server.use(
      http.get("*/v1/search/facets", ({ request }) => {
        asked = new URL(request.url).searchParams;

        return HttpResponse.json({
          aisles: [
            {
              id: "dairy-eggs",
              count: 5,
              types: [
                { id: "milk", count: 2 },
                { id: "plant-milk", count: 3 },
                { id: "not-translated-yet", count: 1 },
              ],
            },
            { id: "not-an-aisle", count: 9, types: [] },
          ],
          brands: [{ name: "Dukat, d.d.", count: 4 }],
        });
      }),
    );

    const response = await ask(
      "locale=en&category=bakery&category=ready-meals/ready-meals&brand=Dukat,%20d.d.",
    );

    expect(asked?.get("aisles")).toBe("bakery");
    expect(asked?.get("types")).toBe("ready-meals");
    expect(asked?.getAll("brand")).toEqual(["Dukat, d.d."]);
    expect(await response.json()).toEqual({
      aisles: [
        {
          value: "dairy-eggs",
          name: "Dairy, cheese and eggs",
          count: 5,
          types: [
            {
              value: "dairy-eggs/plant-milk",
              name: expect.any(String),
              count: 3,
            },
            {
              value: "dairy-eggs/milk",
              name: "Milk, condensed and powdered",
              count: 2,
            },
          ],
        },
        // Picked, but this search has none of them.
        { value: "bakery", name: expect.any(String), count: 0, types: [] },
        {
          value: "ready-meals",
          name: expect.any(String),
          count: 0,
          types: [
            {
              value: "ready-meals/ready-meals",
              name: expect.any(String),
              count: 0,
            },
          ],
        },
      ],
      brands: [{ name: "Dukat, d.d.", count: 4 }],
    });
  });

  it("refuses a language the app does not have", async () => {
    expect((await ask("locale=fr")).status).toBe(400);
  });
});
