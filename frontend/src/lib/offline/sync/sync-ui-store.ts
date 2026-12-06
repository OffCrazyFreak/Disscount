// Module state, because the amber bar, the chips and the user menu live far apart in the tree.
interface ISyncUiState {
  isSheetOpen: boolean;
  /** Set while the sign-out dialog asks what to do with unsent changes. */
  pendingSignOut: (() => Promise<void>) | null;
}

const CLOSED: ISyncUiState = { isSheetOpen: false, pendingSignOut: null };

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

export function askBeforeSignOut(signOut: () => Promise<void>) {
  setState({ ...state, pendingSignOut: signOut });
}

export function dismissSignOutQuestion() {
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
