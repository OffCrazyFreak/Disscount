import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import CreateDiscountedListButton from "@/features/watchlist/components/create-discounted-list-button";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";
import {
  itemOnOffer,
  shopPrice,
  watchedItem,
} from "@/test/fixtures/bell-fixtures";
import { renderWithProviders } from "@/test/render";

const lists = vi.hoisted(() => ({
  createShoppingList: vi.fn(async () => ({ id: "list-1" })),
  addItemToShoppingList: vi.fn(async (..._args: unknown[]) => ({})),
}));

const account = vi.hoisted(() => ({ hasRememberedAccount: false }));

vi.mock("@/context/user-context", () => ({ useUser: () => account }));
vi.mock("@/lib/api", () => ({ shoppingListService: lists }));
vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

async function create(items: IWatchedItem[], tappedShop: string | null) {
  renderWithProviders(
    <CreateDiscountedListButton items={items} tappedShop={tappedShop} />,
  );
  await userEvent.click(screen.getByRole("button"));
  await waitFor(() => expect(lists.addItemToShoppingList).toHaveBeenCalled());

  return lists.addItemToShoppingList.mock.calls.map(([, item]) => {
    const { name, chainCode } = item as { name: string; chainCode: string };
    return [name, chainCode];
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  account.hasRememberedAccount = false;
});

describe("CreateDiscountedListButton", () => {
  const items = [
    itemOnOffer("Kava", [shopPrice("lidl", 230), shopPrice("konzum", 250)]),
    itemOnOffer("Maslac", [shopPrice("konzum", 220)]),
    itemOnOffer("Mlijeko", [shopPrice("lidl", 240)]),
    watchedItem("Sol"),
  ];

  it("adds every offer, under the tapped shop where it can", async () => {
    expect(await create(items, "konzum")).toEqual([
      ["Kava", "konzum"],
      ["Maslac", "konzum"],
      ["Mlijeko", "lidl"],
    ]);
  });

  it("uses the cheapest shop when none was tapped", async () => {
    expect(await create(items, null)).toEqual([
      ["Kava", "lidl"],
      ["Maslac", "konzum"],
      ["Mlijeko", "lidl"],
    ]);
  });

  it("adds a product watched under two barcodes once", async () => {
    const kava = itemOnOffer("Kava", [shopPrice("lidl", 230)]);

    expect(
      await create([kava, { ...kava, productApiId: "stari kod" }], null),
    ).toHaveLength(1);
  });

  it("waits for the first session check, because the list is sent directly", () => {
    account.hasRememberedAccount = true;
    renderWithProviders(
      <CreateDiscountedListButton items={items} tappedShop={null} />,
    );

    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("has nothing to do without an offer", () => {
    renderWithProviders(
      <CreateDiscountedListButton
        items={[watchedItem("Sol")]}
        tappedShop={null}
      />,
    );

    expect(screen.getByRole("button")).toBeDisabled();
  });
});
