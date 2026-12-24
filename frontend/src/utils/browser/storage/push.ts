import { getAppStorage, setAppStorage } from "@/utils/browser/storage/core";

export function isPushCardDismissed(): boolean {
  return getAppStorage().pushCardDismissedAt != null;
}

export function dismissPushCard() {
  setAppStorage({ pushCardDismissedAt: Date.now() });
}
