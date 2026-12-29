import { onlineManager } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import NearbyStoresPlan from "@/features/shopping-lists/detail/components/stores/nearby/nearby-stores-plan";
import type { ShoppingListDto } from "@/lib/api/types";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const phone = vi.hoisted(() => ({
  held: undefined as object | undefined,
  ask: vi.fn(),
}));

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: async () => phone.held,
}));

vi.mock("@/lib/offline/prices/lookup/ask-nearby", () => ({
  askNearby: phone.ask,
}));

vi.mock("@/lib/api/store-directory", () => ({
  useStoreDirectory: () => ({
    data: {
      stores: [
        { chain: "spar", ...store("spar", "S1", 0) },
        { chain: "dm", ...store("dm", "all", 0), lat: null, lon: null },
      ],
    },
  }),
}));

const MILK = "3850000000001";
const BREAD = "3850000000002";
const META = { version: "2026-12-19|2026-12-19T14:07:32Z" };

function money(amountCents: number) {
  return { amountCents, currency: "EUR" };
}

function store(chain: string, code: string, distanceKm: number) {
  return {
    code,
    type: null,
    address: `${chain} ulica 1`,
    city: "Zagreb",
    zipcode: "10000",
    lat: 45.8,
    lon: 15.97,
    distanceKm,
  };
}

const milkAtSpar = {
  askedKey: MILK,
  product: { id: 1, key: MILK, name: "Mlijeko" },
  prices: [
    {
      productId: 1,
      chain: "spar",
      store: "S1",
      date: "2026-12-24",
      priceCents: 135,
      specialCents: null,
    },
  ],
};

const shoppingList = {
  items: [
    { id: "1", name: "Mlijeko", ean: MILK, amount: 2, isChecked: false },
    { id: "2", name: "Kruh", ean: BREAD, amount: 1, isChecked: false },
  ],
} as unknown as ShoppingListDto;

const origin = {
  lat: 45.813049,
  lon: 15.977512,
  source: "gps" as const,
  town: null,
  county: null,
};

function renderPlan(list = shoppingList) {
  return renderWithProviders(
    <NearbyStoresPlan
      shoppingList={list}
      origin={origin}
      towns={[]}
      onPickTown={() => {}}
      isNoted={false}
    />,
  );
}

beforeEach(() => {
  phone.held = undefined;
});

afterEach(() => onlineManager.setOnline(true));

describe("NearbyStoresPlan", () => {
  it("ranks the stores from the phone's prices while the server cannot answer", async () => {
    phone.held = { day: "2026-12-24", prices: ["a"], heldSince: 0 };
    phone.ask.mockResolvedValue([
      {
        ...milkAtSpar,
        prices: [
          ...milkAtSpar.prices,
          {
            ...milkAtSpar.prices[0],
            chain: "dm",
            store: "all",
            date: "2026-12-27",
            priceCents: 10,
          },
        ],
      },
    ]);
    server.use(
      http.post("*/api/cijene/basket-plans", () => HttpResponse.error()),
    );

    renderPlan();

    expect(
      await screen.findByRole("button", { name: "Spar" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/bez podataka o lokaciji/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "dm" }),
    ).not.toBeInTheDocument();
    expect(screen.getAllByText(/24\.12\.2026\./)).toHaveLength(2);
    expect(screen.getByText("Nema 1 od 2")).toBeInTheDocument();
    expect(screen.getByText(/2,70/)).toBeInTheDocument();
    expect(
      screen.getByText(/Najnovije su od 24\.12\.2026\./),
    ).toBeInTheDocument();
  });

  it.each([
    ["2026-12-23", /2,70/],
    ["2026-12-24", /9,99/],
  ])(
    "keeps an online answer of %s unless the phone's prices are newer",
    async (day, total) => {
      phone.held = { day: "2026-12-24", prices: ["a"], heldSince: 0 };
      phone.ask.mockResolvedValue([
        {
          ...milkAtSpar,
          prices: [
            ...milkAtSpar.prices,
            {
              ...milkAtSpar.prices[0],
              chain: "dm",
              store: "all",
              date: "2026-12-27",
              priceCents: 10,
            },
          ],
        },
      ]);
      server.use(
        http.post("*/api/cijene/basket-plans", () =>
          HttpResponse.json({
            itemCount: 2,
            stores: [
              {
                chain: "spar",
                store: store("spar", "S1", 1.2),
                itemsFound: 1,
                total: money(999),
                lines: [
                  { key: MILK, unitPrice: money(500), total: money(999) },
                ],
                missingKeys: [BREAD],
              },
            ],
            split: null,
            meta: { version: `${day}|x` },
          }),
        ),
      );

      renderPlan();

      expect(await screen.findByText(total)).toBeInTheDocument();
    },
  );

  it("does not pass the stores of another distance off as this one's without a connection", async () => {
    server.use(
      http.post("*/api/cijene/basket-plans", () =>
        HttpResponse.json({
          itemCount: 2,
          stores: [
            {
              chain: "spar",
              store: store("spar", "S1", 1.2),
              itemsFound: 1,
              total: money(270),
              lines: [{ key: MILK, unitPrice: money(135), total: money(270) }],
              missingKeys: [BREAD],
            },
          ],
          split: null,
          meta: META,
        }),
      ),
    );
    const { rerender } = renderPlan();
    await screen.findByRole("button", { name: "Spar" });

    onlineManager.setOnline(false);
    rerender(
      <NearbyStoresPlan
        shoppingList={{ items: [shoppingList.items![0]] } as ShoppingListDto}
        origin={origin}
        towns={[]}
        onPickTown={() => {}}
        isNoted={false}
      />,
    );

    expect(
      await screen.findByText(/kad se ponovno spojiš na internet/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Spar" }),
    ).not.toBeInTheDocument();
  });

  it("sends a rounded position and shows the stores, the missing items and a worthwhile split", async () => {
    let sent: unknown = null;
    server.use(
      http.post("*/api/cijene/basket-plans", async ({ request }) => {
        sent = await request.json();

        return HttpResponse.json({
          itemCount: 2,
          stores: [
            {
              chain: "spar",
              store: store("spar", "S1", 1.2),
              itemsFound: 2,
              total: money(420),
              lines: [
                { key: MILK, unitPrice: money(135), total: money(270) },
                { key: BREAD, unitPrice: money(150), total: money(150) },
              ],
              missingKeys: [],
            },
            {
              chain: "konzum",
              store: store("konzum", "K1", 0.4),
              itemsFound: 1,
              total: money(198),
              lines: [{ key: MILK, unitPrice: money(99), total: money(198) }],
              missingKeys: [BREAD],
            },
          ],
          split: {
            stops: [
              {
                chain: "spar",
                store: store("spar", "S1", 1.2),
                keys: [BREAD],
                subtotal: money(150),
              },
              {
                chain: "konzum",
                store: store("konzum", "K1", 0.4),
                keys: [MILK],
                subtotal: money(198),
              },
            ],
            total: money(348),
            saving: money(72),
            savingPercent: 17.1,
          },
          meta: META,
        });
      }),
    );

    renderPlan();

    expect(
      await screen.findByRole("heading", { name: /uštedi 0,72/ }),
    ).toBeInTheDocument();
    expect(sent).toMatchObject({ lat: 45.813, lon: 15.978, radiusKm: 3 });
    expect(screen.getByText("Nema 1 od 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Spar" })).toBeInTheDocument();
    expect(
      screen.getByText("Ukupno 3,48 € umjesto 4,20 € u jednoj trgovini."),
    ).toBeInTheDocument();
  });

  it("limits the coverage claim when a handwritten item is still on the list", async () => {
    const list = {
      ...shoppingList,
      items: [
        ...shoppingList.items!,
        { ...shoppingList.items![0], id: "3", ean: null },
      ],
    };
    server.use(
      http.post("*/api/cijene/basket-plans", () =>
        HttpResponse.json({
          itemCount: 2,
          stores: [
            {
              chain: "spar",
              store: store("spar", "S1", 1),
              itemsFound: 2,
              total: money(420),
              lines: [
                { key: MILK, unitPrice: money(135), total: money(270) },
                { key: BREAD, unitPrice: money(150), total: money(150) },
              ],
              missingKeys: [],
            },
          ],
          split: null,
          meta: META,
        }),
      ),
    );
    renderPlan(list);
    expect(
      await screen.findByText("Svi uspoređeni proizvodi"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Najviše pronađenih proizvoda"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Sve s popisa")).not.toBeInTheDocument();
  });

  it("never pairs earlier prices with a changed quantity", async () => {
    server.use(
      http.post("*/api/cijene/basket-plans", () =>
        HttpResponse.json({
          itemCount: 2,
          stores: [
            {
              chain: "spar",
              store: store("spar", "S1", 1),
              itemsFound: 1,
              total: money(270),
              lines: [{ key: MILK, unitPrice: money(135), total: money(270) }],
              missingKeys: [BREAD],
            },
          ],
          split: null,
          meta: META,
        }),
      ),
    );
    const { rerender } = renderPlan();
    expect(await screen.findByText(/2,70/)).toBeInTheDocument();
    const changed = {
      ...shoppingList,
      items: shoppingList.items.map((item) => ({ ...item, amount: 3 })),
    };
    rerender(
      <NearbyStoresPlan
        shoppingList={changed}
        origin={origin}
        towns={[]}
        onPickTown={() => {}}
        isNoted={false}
      />,
    );
    expect(screen.queryByText(/2,70/)).not.toBeInTheDocument();
    expect(screen.queryByText("Nema 1 od 2")).not.toBeInTheDocument();
  });

  it("says no store sells them when none of the products is known yet", async () => {
    server.use(
      http.post("*/api/cijene/basket-plans", () =>
        HttpResponse.json({ status: 404, code: "not_found" }, { status: 404 }),
      ),
    );

    renderPlan();

    expect(
      await screen.findByText(/još nema ni u jednoj trgovini/),
    ).toBeInTheDocument();
  });

  it("asks for nothing and says so when only plain items are left to buy", () => {
    const plainOnly = {
      items: [
        {
          id: "3",
          name: "Kruh s tržnice",
          ean: null,
          amount: 1,
          isChecked: false,
        },
      ],
    } as unknown as ShoppingListDto;

    renderWithProviders(
      <NearbyStoresPlan
        shoppingList={plainOnly}
        origin={origin}
        towns={[]}
        onPickTown={() => {}}
        isNoted={false}
      />,
    );

    expect(
      screen.getByText("Nema dostupnih cijena za stavke na popisu."),
    ).toBeInTheDocument();
  });
});
