/** Stable key for a store across the price data, the pin lists and the URL. */
export function storeKey(chain: string, code: string): string {
  return `${chain}:${code}`;
}
