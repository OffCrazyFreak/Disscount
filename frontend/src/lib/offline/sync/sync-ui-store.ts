import {
  getCacheIdentity,
  subscribeToCacheIdentity,
} from "@/lib/offline/cache/cache-identity";

// Module state, because the amber bar, the chips and the user menu live far apart in the tree.
interface ISyncUiState {
  isSheetOpen: boolean;
  /** Set while the sign-out dialog asks what to do with unsent changes. */
  pendingSignOut: (() => Promise<void>) | null;
  /** Counted before asking, so the title does not jump while a sync empties the queue. */
  unsentAtAsk: number;
}

const CLOSED: ISyncUiState = {
  isSheetOpen: false,
  pendingSignOut: null,
  unsentAtAsk: 0,
};

let state = CLOSED;
const listeners = new Set<() => void>();

function setState(next: ISyncUiState) {
  state = next;
  for (const listener of listeners) listener();
}

export function openSyncSheet() {
  setState({ ...state, isSheetOpen: true });
}

export function closeSyncSheet() {
  setState({ ...state, isSheetOpen: false });
}

let stopWatchingAccount: (() => void) | null = null;

/** Closes itself if the account changes meanwhile, so the question never signs out the next account. */
export function askBeforeSignOut(
  signOut: () => Promise<void>,
  unsentCount: number,
) {
  const askedFor = getCacheIdentity();
  stopWatchingAccount?.();
  stopWatchingAccount = subscribeToCacheIdentity(() => {
    if (getCacheIdentity() !== askedFor) dismissSignOutQuestion();
  });
  setState({ ...state, pendingSignOut: signOut, unsentAtAsk: unsentCount });
}

export function dismissSignOutQuestion() {
  stopWatchingAccount?.();
  stopWatchingAccount = null;
  setState({ ...state, pendingSignOut: null });
}

export function subscribeSyncUi(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSyncUi() {
  return state;
}

export function getServerSyncUi() {
  return CLOSED;
}
