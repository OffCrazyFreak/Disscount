import {
  aisleOfValue,
  isTypeValue,
} from "@/lib/cijene-api/utils/category-values";

/** Keeping an aisle beside its own types would show the whole aisle, so one of the two gives way. */
export function resolveCategoryPick(
  previous: string[],
  next: string[],
): string[] {
  const added = next.filter((value) => !previous.includes(value));

  // Only a single type picked by hand narrows its aisle; "select all" adds many and must not hide anything.
  if (added.length === 1 && isTypeValue(added[0]!)) {
    const aisle = aisleOfValue(added[0]!);

    return next.filter((value) => value !== aisle);
  }

  const chosen = new Set(next);

  return next.filter(
    (value) => !isTypeValue(value) || !chosen.has(aisleOfValue(value)),
  );
}
