import { getAppStorage, setAppStorage } from "@/utils/browser/storage/core";

export function isPushCardDismissed(): boolean {
  return getAppStorage().pushCardDismissedAt != null;
}

export function dismissPushCard() {
  setAppStorage({ pushCardDismissedAt: Date.now() });
}

export function getLastPushOpenedOn(): string | undefined {
  return getAppStorage().lastPushOpenedOn;
}

export function setLastPushOpenedOn(day: string) {
  setAppStorage({ lastPushOpenedOn: day });
}
