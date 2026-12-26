import { toPeriodOption } from "@/constants/price-history";
import { PeriodOption } from "@/typings/history-period-options";
import type {
  IShoppingListsPreferences,
  ItemGrouping,
} from "@/typings/local-storage";
import { getAppStorage, setAppStorage } from "@/utils/browser/storage/core";

function getListPrefs(listId: string): IShoppingListsPreferences {
  return getAppStorage().shoppingListsPreferences?.[listId] ?? {};
}

function setListPrefs(listId: string, partial: IShoppingListsPreferences) {
  const currentPrefs = getAppStorage().shoppingListsPreferences || {};

  setAppStorage({
    shoppingListsPreferences: {
      ...currentPrefs,
      [listId]: { ...(currentPrefs[listId] || {}), ...partial },
    },
  });
}

/** Price history chart period; the default when none is stored or the stored one no longer exists. */
export function getShoppingListPriceHistoryPeriod(
  listId: string,
): PeriodOption {
  return toPeriodOption(getListPrefs(listId).priceHistoryPeriod);
}

export function setShoppingListPriceHistoryPeriod(
  listId: string,
  period: PeriodOption,
) {
  setListPrefs(listId, { priceHistoryPeriod: period });
}

/** Chains selected in the price history chart. */
export function getShoppingListPriceHistoryChains(
  listId: string,
): string[] | undefined {
  return getListPrefs(listId).priceHistoryChains;
}

export function setShoppingListPriceHistoryChains(
  listId: string,
  chains: string[],
) {
  setListPrefs(listId, { priceHistoryChains: chains });
}

const ITEM_GROUPINGS: readonly string[] = ["name", "store", "aisle"];

function isItemGrouping(value: unknown): value is ItemGrouping {
  return typeof value === "string" && ITEM_GROUPINGS.includes(value);
}

/** How this device shows a list's items; a list nobody picked a view for opens by aisle (owner, 2026-12-13). */
export function getShoppingListGrouping(listId: string): ItemGrouping {
  const prefs = getListPrefs(listId);

  if (isItemGrouping(prefs.groupBy)) return prefs.groupBy;
  // Older versions stored a switch: on was by store, and off was a picked A to Z.
  if (prefs.groupByStore !== undefined) {
    return prefs.groupByStore ? "store" : "name";
  }

  return "aisle";
}

export function setShoppingListGrouping(
  listId: string,
  grouping: ItemGrouping,
) {
  setListPrefs(listId, { groupBy: grouping, groupByStore: undefined });
}

/** The caller validates the value. */
export function getStoreOptimizeMode(): string | undefined {
  return getAppStorage().storeOptimizeMode;
}

export function setStoreOptimizeMode(mode: string) {
  setAppStorage({ storeOptimizeMode: mode });
}
