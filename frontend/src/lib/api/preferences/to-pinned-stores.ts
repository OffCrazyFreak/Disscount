/** A pinned chain has no name of its own to save, so its code stands for both. */
export function toPinnedStores(chainCodes: string[]) {
  return chainCodes.map((code) => ({ storeApiId: code, storeName: code }));
}
