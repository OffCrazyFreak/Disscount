import { useSyncExternalStore } from "react";

interface IAskCardState {
  /** The card is on the page and only waits for a watched product. */
  isWaiting: boolean;
  /** A product was just added, which the card then says in place of the toast that would cover it. */
  isAfterWatch: boolean;
}

const EMPTY: IAskCardState = { isWaiting: false, isAfterWatch: false };

const listeners = new Set<() => void>();
let state = EMPTY;

export function setAskCardState(patch: Partial<IAskCardState>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

/** True when the card will say that the product was added, so nobody else has to. */
export function sayWatchedOnAskCard(): boolean {
  if (state.isWaiting) setAskCardState({ isAfterWatch: true });

  return state.isWaiting;
}

export function useIsAskAfterWatch(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
    () => state.isAfterWatch,
    () => false,
  );
}
