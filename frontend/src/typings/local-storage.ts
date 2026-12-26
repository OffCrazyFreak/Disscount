import { ViewMode } from "@/typings/view-mode";
import { PeriodOption } from "@/typings/history-period-options";

// One source for the type and its runtime validation, so they can't drift.
export const LOGIN_METHODS = ["email", "google", "facebook"] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];

export interface IProductChartPreferences {
  period?: PeriodOption;
  chains?: string[];
}

export interface IProductsPreferences {
  [productEan: string]: IProductChartPreferences | undefined;
}

export interface IShoppingListsPreferences {
  priceHistoryPeriod?: PeriodOption;
  priceHistoryChains?: string[];
  /** Read only to carry over the view older versions stored; groupBy replaced it. */
  groupByStore?: boolean;
  groupBy?: ItemGrouping;
  [key: string]: unknown;
}

export interface IOfflinePricesPreferences {
  isOff?: boolean;
  radiusKm?: number;
}

export type ItemGrouping = "name" | "store" | "aisle";

// Never holds passwords or base64 images; see useFormDraft's exclude.
export interface IFormDraft {
  savedAt: number;
  // The cache identity that wrote it; drafts written before this field never match one.
  owner: string;
  values: Record<string, unknown>;
}

export interface IKnownSession {
  userId: string;
  sessionId: string | null; // Null when signed out before this device saw the session's id
}

export interface IPendingSignOut extends IKnownSession {
  isServerEnded: boolean; // Kept until a session read confirms it, so a stale answer cannot sign back in
}

export interface IAppData {
  viewModes?: Record<string, ViewMode>;
  productsPreferences?: IProductsPreferences;
  shoppingListsPreferences?: Record<string, IShoppingListsPreferences>;
  lastLoginMethod?: LoginMethod;
  lastSession?: IKnownSession | null; // The session this device last saw, so an offline sign-out can name it
  pendingSignOut?: IPendingSignOut | null; // A sign-out until a session read shows that session is gone
  installBannerDismissedAt?: number;
  lastPushOpenedOn?: string; // The day of the last push the lost tap check has dealt with; cleared on sign-out
  weeklyEmailCardDismissedAt?: number; // The same for the card that offers the weekly email
  pushCardDismissedAt?: number; // "Ne sada" on this device; the card never comes back by itself
  storeOptimizeMode?: string;
  preferredCameraId?: string; // Manually chosen scanner camera; absent means auto-pick
  formDrafts?: Record<string, IFormDraft>;
  mapRecentSearches?: string[];
  offlinePrices?: IOfflinePricesPreferences; // Per phone, as each keeps its own files
  productRecentSearches?: string[]; // Cleared when a session ends
  [key: string]: unknown;
}
