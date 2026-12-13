import type { AisleId } from "@/lib/aisles/aisle-order";

export interface IAisleGroup<T> {
  /** Null for "Ostalo": typed items and products no checked label or sure guess places. */
  aisleId: AisleId | null;
  items: T[];
}

/** Groups in walk order, "Ostalo" last; items keep their order inside a group and empty aisles drop out. */
export function groupByAisle<T>(
  items: readonly T[],
  aisleOf: (item: T) => string | null | undefined,
  order: readonly AisleId[],
): IAisleGroup<T>[] {
  const byAisle = new Map<string, T[]>();
  const other: T[] = [];
  const known = new Set<string>(order);

  for (const item of items) {
    const aisleId = aisleOf(item);

    if (aisleId == null || !known.has(aisleId)) {
      other.push(item);
      continue;
    }

    const bucket = byAisle.get(aisleId);
    if (bucket) bucket.push(item);
    else byAisle.set(aisleId, [item]);
  }

  const groups: IAisleGroup<T>[] = order
    .filter((aisleId) => byAisle.has(aisleId))
    .map((aisleId) => ({ aisleId, items: byAisle.get(aisleId) ?? [] }));

  return other.length > 0
    ? [...groups, { aisleId: null, items: other }]
    : groups;
}
