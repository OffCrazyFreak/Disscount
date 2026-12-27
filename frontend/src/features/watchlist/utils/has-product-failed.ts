import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { httpStatus } from "@/lib/offline/writes/failure-policy";

type ProductQuery = Parameters<typeof hasLoadFailed>[0] & { error: unknown };

/** A product that did not load, unlike one no store sells (a 404). */
export function hasProductFailed(
  query: ProductQuery | undefined,
  hasUnverifiedAccount: boolean,
): boolean {
  if (!query || httpStatus(query.error) === 404) return false;

  // After a failed session check nothing is asked for, so what is not saved stays missing.
  return (
    hasLoadFailed(query) || (hasUnverifiedAccount && query.data === undefined)
  );
}
