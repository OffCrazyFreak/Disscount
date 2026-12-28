import type { ReactNode } from "react";
import type { ComponentProps } from "react";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ShoppingListItems from "@/features/shopping-lists/detail/components/items/shopping-list-items";
import type { ItemPriceState } from "@/features/shopping-lists/detail/utils/item-price-state";
import { SHOPPING_LIST_QUERY_KEYS } from "@/lib/api/shopping-lists/keys";
import type { ShoppingListDto, ShoppingListItemDto } from "@/lib/api/types";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";
import { UNSET_ITEM_FIELDS } from "@/test/backend/unset-item-fields";

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));

// The store groups' headers read the session; this file tests the rows under them.
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ isAuthenticated: false }),
}));

// The owner's quick add field is a combobox with its own status line; it has its own tests.
vi.mock(
  "@/features/shopping-lists/detail/components/items/shopping-list-quick-add",
  () => ({ default: () => null }),
);

// Radix measures the select trigger, jsdom has no ResizeObserver, and every row asks for its photo.
beforeEach(() => {
  server.use(
    http.get("*/api/products/images/thumbnails", () =>
      HttpResponse.json({ thumbnails: {} }),
    ),
  );
});

function item(id: string, extra: Partial<ShoppingListItemDto> = {}) {
  return {
    ...UNSET_ITEM_FIELDS,
    id,
    ean: id,
    name: id,
    amount: 1,
    isChecked: false,
    shoppingListId: "list-1",
    createdAt: "2026-10-27T00:00:00",
    ...extra,
  } satisfies ShoppingListItemDto;
}

function renderItems(
  items: ShoppingListItemDto[],
  priceStates: Record<string, ItemPriceState>,
  onRetryPrices = vi.fn(async () => true),
) {
  const view = renderWithProviders(
    listItems(items, priceStates, onRetryPrices),
  );

  return { onRetryPrices, rerender: view.rerender, container: view.container };
}

interface IListPrices {
  cheapestStores?: Record<string, string>;
  storePrices?: Record<string, Record<string, number>>;
  myAccess?: ShoppingListDto["myAccess"];
  itemAisles?: Record<string, string>;
  aisleOrder?: string[] | null;
}

function listItems(
  items: ShoppingListItemDto[],
  priceStates: Record<string, ItemPriceState>,
  onRetryPrices = vi.fn(async () => true),
  {
    cheapestStores = {},
    storePrices = {},
    myAccess = "OWNER",
    itemAisles = {},
    aisleOrder = null,
  }: IListPrices = {},
) {
  const list: ShoppingListDto = {
    id: "list-1",
    title: "Tjedni",
    ownerId: null,
    linkAccess: null,
    myAccess,
    aisleOrder,
    createdAt: "2026-10-27T00:00:00",
    updatedAt: "2026-10-27T00:00:00",
    items,
  };

  return (
    <ShoppingListItems
      shoppingList={list}
      cheapestStores={cheapestStores}
      isPricesLoading={false}
      averagePrices={{}}
      storePrices={storePrices}
      priceStates={priceStates}
      itemAisles={itemAisles}
      isRetryingPrices={false}
      onRetryPrices={onRetryPrices}
    />
  );
}

describe("ShoppingListItems price states", () => {
  it("says why each store select is unavailable, and keeps it focusable", () => {
    renderItems([item("a"), item("b"), item("c")], {
      a: "failed",
      b: "offline",
      c: "noPrices",
    });

    // Rows sort by name, so the selects come back as a, b, c.
    const [failed, offline, noPrices] = screen.getAllByRole("combobox");

    expect(failed).toHaveAccessibleName("Trgovina Cijene se nisu učitale");
    expect(failed).toHaveAccessibleDescription(
      "Cijene za 1 stavku nisu se učitale.",
    );

    expect(offline).toHaveAccessibleName(
      "Trgovina Cijene nisu spremljene za rad bez interneta",
    );
    expect(offline).toHaveAccessibleDescription("");

    expect(noPrices).toHaveAccessibleName("Trgovina Nema cijena u trgovinama");

    for (const select of [failed, offline, noPrices]) {
      expect(select).toHaveAttribute("aria-disabled", "true");
      expect(select).not.toBeDisabled();
    }
  });

  it.each(["noPrices", "failed"] as const)(
    "does not open a %s select from the keyboard",
    async (priceState) => {
      const user = userEvent.setup();
      renderItems([item("a")], { a: priceState });

      screen.getByRole("combobox").focus();
      await user.keyboard("{Enter}{ArrowDown} ");

      expect(screen.getByRole("combobox")).toHaveFocus();
      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    },
  );

  it("counts failed items in one status with one retry", async () => {
    const user = userEvent.setup();
    const { onRetryPrices: onRetry } = renderItems(
      [item("a"), item("b"), item("c")],
      {
        a: "failed",
        b: "failed",
        c: "ready",
      },
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      "Cijene za 2 stavke nisu se učitale.",
    );

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows no empty price beside an unavailable store select", () => {
    renderItems([item("a", { quantity: "1", unit: "kg" })], { a: "noPrices" });

    expect(screen.queryByText(/~/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\/kg/)).not.toBeInTheDocument();
  });

  it("keeps the reason visible next to a store the item already has", () => {
    renderItems([item("a", { chainCode: "konzum" })], { a: "offline" });

    expect(screen.getByRole("combobox")).toHaveTextContent(
      "Konzum: Cijene nisu spremljene za rad bez interneta",
    );
  });

  it("moves focus to the outcome when a retry loads every price", async () => {
    const user = userEvent.setup();
    const items = [item("a")];
    const { rerender } = renderItems(items, { a: "failed" });

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    rerender(listItems(items, { a: "ready" }));

    expect(screen.getByText("Cijene su učitane.")).toHaveFocus();
  });

  it("claims nothing when a retry fails and the failed item is removed", async () => {
    const user = userEvent.setup();
    const { rerender } = renderItems(
      [item("a"), item("b")],
      { a: "failed", b: "ready" },
      vi.fn(async () => false),
    );

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    rerender(listItems([item("b")], { b: "ready" }));

    expect(screen.queryByText("Cijene su učitane.")).not.toBeInTheDocument();
  });

  it("retires the success line once a new failure appears", async () => {
    const user = userEvent.setup();
    const { rerender } = renderItems([item("a")], { a: "failed" });

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    rerender(listItems([item("a")], { a: "ready" }));
    expect(screen.getByText("Cijene su učitane.")).toBeInTheDocument();

    rerender(listItems([item("a"), item("b")], { a: "ready", b: "failed" }));
    rerender(listItems([item("a")], { a: "ready" }));

    expect(screen.queryByText("Cijene su učitane.")).not.toBeInTheDocument();
  });

  it("claims nothing for a retry that a newer failure overtook", async () => {
    const user = userEvent.setup();
    let finishRetry: (loadedAll: boolean) => void = () => {};
    const onRetry = vi.fn(
      () => new Promise<boolean>((resolve) => (finishRetry = resolve)),
    );
    const { rerender } = renderItems([item("a")], { a: "failed" }, onRetry);

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    rerender(
      listItems([item("a"), item("b")], { a: "failed", b: "failed" }, onRetry),
    );
    await act(async () => finishRetry(true));
    rerender(listItems([item("a")], { a: "ready" }, onRetry));

    expect(screen.queryByText("Cijene su učitane.")).not.toBeInTheDocument();
  });

  it("shows a skeleton instead of a store select while prices load", () => {
    renderItems([item("a")], { a: "loading" });

    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("gives a plain item a price field, a store select and a rename button", () => {
    // A plain item has no lookup, so useShoppingListData gives it no price state.
    const { container } = renderItems([item("staklenke", { ean: null })], {});

    expect(
      screen.getByRole("textbox", { name: "Cijena po komadu za staklenke" }),
    ).toHaveAttribute("placeholder", "Bez cijene");
    expect(screen.getByRole("combobox")).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Preimenuj staklenke" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /staklenke/ })).toBeNull();
    expect(container.querySelector('[data-slot="skeleton"]')).toBeNull();
  });

  it("lets a shopper price a plain item but not rename it", () => {
    renderWithProviders(
      listItems([item("staklenke", { ean: null })], {}, undefined, {
        myAccess: "SHOP",
      }),
    );

    expect(
      screen.getByRole("textbox", { name: "Cijena po komadu za staklenke" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Preimenuj staklenke" }),
    ).not.toBeInTheDocument();
  });

  it("shows a viewer the plain item's price as text", () => {
    renderWithProviders(
      listItems(
        [item("staklenke", { ean: null, storePrice: 2.5 })],
        {},
        undefined,
        { myAccess: "VIEW" },
      ),
    );

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText(/2,50/)).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeDisabled();
  });
});

describe("ShoppingListItems focus", () => {
  const konzumPrices: IListPrices = {
    cheapestStores: { a: "konzum" },
    storePrices: { a: { konzum: 1.5 } },
  };

  it("keeps focus on a row's store select when its prices turn ready", () => {
    const items = [item("a")];
    const { rerender } = renderItems(items, { a: "failed" });

    screen.getByRole("combobox").focus();
    rerender(listItems(items, { a: "ready" }, undefined, konzumPrices));

    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("moves a viewer's focus to the item name, since their live select is disabled", () => {
    const items = [item("a")];
    const viewer: IListPrices = { ...konzumPrices, myAccess: "VIEW" };
    const { rerender } = renderWithProviders(
      listItems(items, { a: "failed" }, undefined, { myAccess: "VIEW" }),
    );

    screen.getByRole("combobox").focus();
    rerender(listItems(items, { a: "ready" }, undefined, viewer));

    expect(screen.getByRole("link", { name: "a" })).toHaveFocus();
  });

  it("keeps focus on the row when it moves into its store's group", async () => {
    const user = userEvent.setup();
    const items = [item("a")];
    const { rerender } = renderItems(items, { a: "failed" });

    await user.click(
      screen.getByRole("button", { name: "Prikaz: Po odjelima" }),
    );
    await user.click(
      screen.getByRole("menuitemradio", { name: "Po trgovinama" }),
    );
    screen.getByRole("combobox").focus();
    rerender(listItems(items, { a: "ready" }, undefined, konzumPrices));

    expect(screen.getByRole("combobox")).toHaveFocus();
  });

  it("hands focus to the retried row when a retry ends in no prices", async () => {
    const user = userEvent.setup();
    const items = [item("a")];
    const onRetry = vi.fn(async () => false);
    const { rerender } = renderItems(items, { a: "failed" }, onRetry);

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    rerender(listItems(items, { a: "noPrices" }, onRetry));

    await waitFor(() => expect(screen.getByRole("combobox")).toHaveFocus());
  });

  it("focuses the items tab panel when the retried row is gone", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn(async () => false);
    // On the page the items sit in a tab panel; this stands in for it.
    const inPanel = (children: ReactNode) => (
      <div role="tabpanel" aria-label="Proizvodi" tabIndex={0}>
        {children}
      </div>
    );
    const view = renderWithProviders(
      inPanel(listItems([item("a")], { a: "failed" }, onRetry)),
    );

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    view.rerender(inPanel(listItems([item("b")], { b: "ready" }, onRetry)));

    await waitFor(() =>
      expect(screen.getByRole("tabpanel", { name: "Proizvodi" })).toHaveFocus(),
    );
  });

  it("focuses the items section when no tab panel is left", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn(async () => false);
    const view = renderWithProviders(
      listItems([item("a")], { a: "failed" }, onRetry),
    );

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    view.rerender(listItems([], {}, onRetry));

    // A list left with only its products renders no tab panel around them.
    await waitFor(() =>
      expect(document.activeElement).toHaveAttribute("tabindex", "-1"),
    );
  });

  it("leaves focus alone when the retry button no longer had it", async () => {
    const user = userEvent.setup();
    const items = [item("a")];
    const onRetry = vi.fn(async () => false);
    const { rerender } = renderItems(items, { a: "failed" }, onRetry);

    const retry = screen.getByRole("button", { name: "Pokušaj ponovno" });
    await user.click(retry);
    await waitFor(() => expect(onRetry).toHaveBeenCalled());
    act(() => retry.blur());
    rerender(listItems(items, { a: "noPrices" }, onRetry));

    // The handoff would run in this tick; give it the same chance the other tests do.
    await act(async () => {});
    expect(document.body).toHaveFocus();
  });

  it("prefers the retried row that still has no prices", async () => {
    const user = userEvent.setup();
    const items = [item("a"), item("b")];
    const onRetry = vi.fn(async () => false);
    const { rerender } = renderItems(
      items,
      { a: "failed", b: "failed" },
      onRetry,
    );

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    rerender(
      listItems(items, { a: "ready", b: "noPrices" }, onRetry, konzumPrices),
    );

    const [, noPrices] = screen.getAllByRole("combobox");
    await waitFor(() => expect(noPrices).toHaveFocus());
  });
});

describe("ShoppingListItems views", () => {
  const aisles: IListPrices = {
    itemAisles: { kruh: "bakery", mlijeko: "dairy-eggs", jogurt: "dairy-eggs" },
  };
  const items = [
    item("mlijeko"),
    item("četkice"),
    item("kruh"),
    item("jogurt"),
  ];

  function groupHeadings() {
    return screen
      .getAllByRole("heading", { level: 3 })
      .map((heading) => heading.textContent);
  }

  it("opens a list nobody picked a view for by aisle, in the walk order, with Ostalo last", () => {
    renderWithProviders(listItems(items, {}, undefined, aisles));

    expect(groupHeadings()).toEqual([
      "Pekarski proizvodi",
      "Mliječni proizvodi, sirevi i jaja",
      "Ostalo",
    ]);
  });

  it("walks the list's own aisle order", () => {
    renderWithProviders(
      listItems(items, {}, undefined, {
        ...aisles,
        aisleOrder: ["dairy-eggs", "bakery"],
      }),
    );

    expect(groupHeadings()).toEqual([
      "Mliječni proizvodi, sirevi i jaja",
      "Pekarski proizvodi",
      "Ostalo",
    ]);
  });

  it("carries over the store view older versions saved", () => {
    localStorage.setItem(
      "pingai_app",
      JSON.stringify({
        shoppingListsPreferences: { "list-1": { groupByStore: false } },
      }),
    );
    renderWithProviders(listItems(items, {}, undefined, aisles));

    expect(
      screen.getByRole("button", { name: "Prikaz: Abecedno" }),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("lets an editor reorder the aisles but not a shopper", () => {
    const { unmount } = renderWithProviders(
      listItems(items, {}, undefined, aisles),
    );
    expect(
      screen.getByRole("button", { name: "Redoslijed odjela" }),
    ).toBeVisible();
    unmount();

    renderWithProviders(
      listItems(items, {}, undefined, { ...aisles, myAccess: "SHOP" }),
    );
    expect(
      screen.queryByRole("button", { name: "Redoslijed odjela" }),
    ).toBeNull();
  });
});

describe("ShoppingListItems default store", () => {
  const konzumPrices: IListPrices = {
    cheapestStores: { a: "konzum" },
    storePrices: { a: { konzum: 1.5, lidl: 1.8 } },
  };

  // The list sits in the cache as it does on the page, so a write has an item to send.
  function renderCachedList(items: ShoppingListItemDto[]) {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId("list-1"), {
      id: "list-1",
      items,
    });

    const writes: unknown[] = [];
    server.use(
      http.patch("*/api/shopping-lists/list-1/items/a", async ({ request }) => {
        const body = await request.json();
        writes.push(body);

        return HttpResponse.json({ ...items[0], ...(body as object) });
      }),
      http.get("*/api/shopping-lists/*", () =>
        HttpResponse.json({ id: "list-1", items }),
      ),
    );

    renderWithProviders(
      listItems(items, { a: "ready" }, undefined, konzumPrices),
      { queryClient },
    );

    return writes;
  }

  it("shows the cheapest store without saving it", async () => {
    const writes = renderCachedList([item("a")]);

    expect(screen.getByRole("combobox")).toHaveTextContent("Konzum");
    // eslint-disable-next-line no-restricted-syntax -- negative check: gives a stray store write time to land first
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(writes).toEqual([]);
  });

  it("keeps a store the item already has", () => {
    renderCachedList([item("a", { chainCode: "lidl" })]);

    expect(screen.getByRole("combobox")).toHaveTextContent("Lidl");
  });

  it("saves the shown store when it is picked", async () => {
    // Radix reads pointer capture and scrolls the open list, which jsdom lacks.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
    const user = userEvent.setup();
    const writes = renderCachedList([item("a")]);

    await user.click(screen.getByRole("combobox"));
    await user.click(await screen.findByRole("option", { name: /Konzum/ }));

    await waitFor(() =>
      expect(writes).toEqual([
        expect.objectContaining({ chainCode: "konzum" }),
      ]),
    );
  });

  it("saves the shown store and its price when the item is ticked", async () => {
    const user = userEvent.setup();
    const writes = renderCachedList([item("a")]);

    await user.click(screen.getByRole("checkbox"));

    await waitFor(() =>
      expect(writes).toEqual([
        expect.objectContaining({
          isChecked: true,
          chainCode: "konzum",
          storePrice: 1.5,
        }),
      ]),
    );
  });
});

describe("ShoppingListItems plain item writes", () => {
  function renderCachedPlainItem(plain: ShoppingListItemDto) {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId("list-1"), {
      id: "list-1",
      items: [plain],
    });

    const writes: Array<Record<string, unknown>> = [];
    server.use(
      http.patch("*/api/shopping-lists/list-1/items/a", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        writes.push(body);

        return HttpResponse.json({ ...plain, ...body });
      }),
      http.get("*/api/shopping-lists/*", () =>
        HttpResponse.json({ id: "list-1", items: [plain] }),
      ),
    );

    renderWithProviders(listItems([plain], {}), { queryClient });

    return writes;
  }

  it("saves a typed price, read with a decimal comma, on leaving the field", async () => {
    const user = userEvent.setup();
    const writes = renderCachedPlainItem(item("a", { ean: null }));

    await user.type(
      screen.getByRole("textbox", { name: "Cijena po komadu za a" }),
      "2,5",
    );
    await user.tab();

    await waitFor(() =>
      expect(writes).toEqual([expect.objectContaining({ storePrice: 2.5 })]),
    );
  });

  it("keeps the saved price when the typed text is not a price", async () => {
    const user = userEvent.setup();
    const writes = renderCachedPlainItem(
      item("a", { ean: null, storePrice: 3.5 }),
    );
    const field = screen.getByRole("textbox", {
      name: "Cijena po komadu za a",
    });

    await user.clear(field);
    await user.type(field, "abc");
    await user.tab();

    expect(field).toHaveValue("3,50");
    expect(writes).toEqual([]);
  });

  it("sends a tick after the price saved before it, and keeps that price", async () => {
    const user = userEvent.setup();
    const plain = item("a", { ean: null });
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    queryClient.setQueryData(SHOPPING_LIST_QUERY_KEYS.byId("list-1"), {
      id: "list-1",
      items: [plain],
    });

    let releasePrice!: () => void;
    const priceHeld = new Promise<void>((resolve) => (releasePrice = resolve));
    const arrived: Array<Record<string, unknown>> = [];
    // The server keeps the last write, so a refetch between the two reads what the first one saved.
    let saved: Record<string, unknown> = plain;
    server.use(
      http.patch("*/api/shopping-lists/list-1/items/a", async ({ request }) => {
        const body = (await request.json()) as Record<string, unknown>;
        arrived.push(body);
        if (arrived.length === 1) await priceHeld;
        saved = { ...saved, ...body };

        return HttpResponse.json(saved);
      }),
      http.get("*/api/shopping-lists/*", () =>
        HttpResponse.json({ id: "list-1", items: [saved] }),
      ),
    );
    renderWithProviders(listItems([plain], {}), { queryClient });

    await user.type(
      screen.getByRole("textbox", { name: "Cijena po komadu za a" }),
      "2",
    );
    await user.click(screen.getByRole("checkbox"));

    await waitFor(() => expect(arrived).toHaveLength(1));
    // eslint-disable-next-line no-restricted-syntax -- negative check: gives a stray second request time to land first
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(arrived).toHaveLength(1);

    releasePrice();

    await waitFor(() =>
      // Each sends only what changed, so the tick cannot carry an older price back.
      expect(arrived).toEqual([{ storePrice: 2 }, { isChecked: true }]),
    );
  });

  it("keeps a typed price when the item is unticked", async () => {
    const user = userEvent.setup();
    const writes = renderCachedPlainItem(
      item("a", { ean: null, isChecked: true, storePrice: 3 }),
    );

    await user.click(screen.getByRole("checkbox"));

    await waitFor(() =>
      // The price is left out, so the server keeps it.
      expect(writes).toEqual([{ isChecked: false }]),
    );
  });

  it("renames a plain item through its dialog", async () => {
    const user = userEvent.setup();
    const writes = renderCachedPlainItem(item("a", { ean: null }));

    await user.click(screen.getByRole("button", { name: "Preimenuj a" }));
    const field = await screen.findByRole("textbox", { name: /Naziv/ });
    await user.clear(field);
    await user.type(field, "Staklenke{Enter}");

    await waitFor(() =>
      expect(writes).toEqual([expect.objectContaining({ name: "Staklenke" })]),
    );
  });
});
