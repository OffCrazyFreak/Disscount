import type { ReactNode } from "react";
import { cleanup, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import WatchlistList from "@/features/watchlist/components/watchlist-list";
import type { WatchlistItemDto } from "@/lib/api/types";
import type {
  IPriceContext,
  IWatchedItem,
} from "@/lib/watchlist/watchlist-types";
import {
  itemOnOffer,
  shopPrice,
  watchedItem,
} from "@/test/fixtures/bell-fixtures";
import { renderWithProviders } from "@/test/render";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/watchlist",
}));

// The card has its own tests; here only what the watchlist puts in it.
vi.mock("@/components/custom/product/product-card", () => ({
  default: ({
    name,
    trailing,
    actions,
  }: Record<"name" | "trailing" | "actions", ReactNode>) => (
    <article aria-label={String(name)}>
      {trailing}
      {actions}
    </article>
  ),
}));

// Its look carries the answer; here only what the card says about the rule.
vi.mock(
  "@/features/watchlist/components/item/watchlist-threshold-badges",
  () => ({
    default: ({
      items,
      isAchieved,
    }: {
      items: WatchlistItemDto[];
      isAchieved: (rule: WatchlistItemDto) => boolean;
    }) => <p>{items.every(isAchieved) ? "pravilo da" : "pravilo ne"}</p>,
  }),
);

const marksSeen = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notifications/use-mark-price-drops-seen", () => ({
  useMarkPriceDropsSeen: marksSeen,
}));

const PRICES: IPriceContext = {
  pricesLoading: false,
  hasPrices: true,
  hasPinnedStores: true,
};

function renderList(
  items: IWatchedItem[],
  { shop = null as string | null, prices = {} as Partial<IPriceContext> } = {},
) {
  renderWithProviders(
    <WatchlistList
      items={items}
      prices={{ ...PRICES, ...prices }}
      shop={shop}
      isLoading={false}
      productsLoading={false}
      query=""
    />,
  );
}

function card(name: string) {
  return screen.getByRole("article", { name });
}

function cardNames() {
  return screen
    .getAllByRole("article")
    .map((element) => element.getAttribute("aria-label"));
}

it("marks as seen the offers of the products it lists", () => {
  const milk = itemOnOffer("Mlijeko", [shopPrice("lidl", 240)]);
  renderList([milk, watchedItem("Sol")]);

  expect(marksSeen).toHaveBeenLastCalledWith([milk.offer]);
});

describe("a watched product's price", () => {
  it("judges the rule on the shop the card shows, not on the cheapest one", () => {
    const milk = itemOnOffer("Mlijeko", [
      shopPrice("lidl", 240),
      shopPrice("konzum", 285),
    ]);

    renderList([milk]);
    expect(card("Mlijeko")).toHaveTextContent("pravilo da");
    cleanup();

    renderList([milk], { shop: "konzum" });
    expect(card("Mlijeko")).toHaveTextContent("pravilo ne");
  });

  it("shows an offer with its percent, the usual price and its shops", () => {
    renderList([itemOnOffer("Maslac", [shopPrice("konzum", 225, 219)])]);

    expect(card("Maslac")).toHaveTextContent(/od 2,19\s€ \(-25%\)/);
    expect(card("Maslac")).toHaveTextContent(/obično 3,00\s€/);
    expect(
      within(card("Maslac")).getByRole("button", {
        name: "Trgovine u kojima je jeftinije",
      }),
    ).toBeInTheDocument();
  });

  it("shows a product at its usual price without a percent or a shop list", () => {
    renderList([watchedItem("Sol")]);

    expect(card("Sol")).toHaveTextContent(/3,00\s€/);
    expect(card("Sol")).not.toHaveTextContent("(");
    expect(
      within(card("Sol")).queryByRole("button", { name: /jeftinije/ }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ["before its first check", { price: undefined }, "Provjeravamo cijene..."],
    [
      "with too little history",
      {
        price: {
          productApiId: "Sol",
          bestAvgCents: 300,
          bestLowestCents: 300,
          usualCents: null,
        },
      },
      "Premalo starijih cijena",
    ],
    [
      "sold out in the person's stores",
      {
        price: {
          productApiId: "Sol",
          bestAvgCents: null,
          bestLowestCents: null,
          usualCents: 300,
        },
      },
      "Nema u tvojim trgovinama",
    ],
  ])("says so %s", (_, overrides, text) => {
    renderList([watchedItem("Sol", overrides)]);

    expect(card("Sol")).toHaveTextContent(text);
  });

  it("blames the loading, not the product, when the prices never arrived", () => {
    renderList([watchedItem("Sol", { price: undefined })], {
      prices: { hasPrices: false },
    });

    expect(card("Sol")).toHaveTextContent("Nije učitano");
  });

  it("asks for the stores where their price would be, with the usual price under it", () => {
    renderList([itemOnOffer("Maslac", [shopPrice("konzum", 225)])], {
      prices: { hasPinnedStores: false },
    });

    expect(
      within(card("Maslac")).getByRole("button", {
        name: "Postavi preference",
      }),
    ).toBeInTheDocument();
    expect(card("Maslac")).toHaveTextContent(/obično 3,00\s€/);
    expect(card("Maslac")).not.toHaveTextContent("2,25");
  });
});

describe("the view of one shop", () => {
  const items = [
    watchedItem("Sol"),
    itemOnOffer("Kava", [shopPrice("lidl", 230), shopPrice("konzum", 250)]),
    itemOnOffer("Maslac", [shopPrice("konzum", 220)]),
    itemOnOffer("Mlijeko", [shopPrice("lidl", 240)]),
  ];

  it("leads with that shop's offers at its own prices, and keeps the rest", () => {
    renderList(items, { shop: "konzum" });

    expect(screen.getByRole("heading", { name: "Konzum" })).toBeInTheDocument();
    expect(screen.getByText("2 jeftinija")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Ostali praćeni proizvodi" }),
    ).toBeInTheDocument();
    expect(cardNames()).toEqual(["Maslac", "Kava", "Mlijeko", "Sol"]);
    expect(card("Kava")).toHaveTextContent(/2,50\s€ \(-17%\)/);
  });

  it("shows the normal page for a shop with nothing on offer any more", () => {
    renderList(items, { shop: "spar" });

    expect(
      screen.queryByRole("heading", { name: "Ostali praćeni proizvodi" }),
    ).not.toBeInTheDocument();
    expect(card("Kava")).toHaveTextContent(/2,30\s€/);
  });
});
