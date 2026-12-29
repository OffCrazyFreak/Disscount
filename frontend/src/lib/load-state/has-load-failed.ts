interface ILoadState {
  data: unknown;
  isEnabled: boolean;
  isError: boolean;
  isPaused: boolean;
  isPlaceholderData: boolean;
}

/** Nothing to show because it did not load. Waiting for a connection counts, a load nobody asked for does not. */
export function hasLoadFailed(query: ILoadState): boolean {
  const isMissing =
    query.data === undefined ||
    // Offline, the previous search's answer would stay under the new search for good.
    (query.isPlaceholderData && query.isPaused);

  return isMissing && query.isEnabled && (query.isError || query.isPaused);
}
