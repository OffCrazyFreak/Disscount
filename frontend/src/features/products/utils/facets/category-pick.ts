import {
  aisleOfValue,
  isTypeValue,
} from "@/lib/cijene-api/utils/category-values";

/** The newer pick wins between an aisle and its own types, since keeping both would show the whole aisle. */
export function resolveCategoryPick(
  previous: string[],
  next: string[],
): string[] {
  const added = new Set(next.filter((value) => !previous.includes(value)));
  const chosen = new Set(next);
  const narrowed = new Set(
    [...added]
      .filter(isTypeValue)
      .map(aisleOfValue)
      .filter((aisle) => !added.has(aisle)),
  );

  return next.filter((value) =>
    isTypeValue(value)
      ? !chosen.has(aisleOfValue(value)) || narrowed.has(aisleOfValue(value))
      : !narrowed.has(value),
  );
}
