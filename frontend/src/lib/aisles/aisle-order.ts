import type aisles from "@/i18n/messages/hr/aisles.json";

export type AisleId = keyof typeof aisles;

// Chilled and frozen aisles end the food, so they spend the least time out of the cold (owner, 2026-12-13).
export const DEFAULT_AISLE_ORDER: readonly AisleId[] = [
  "fruit-vegetables",
  "bakery",
  "staples",
  "oils-sauces-canned",
  "breakfast-spreads",
  "sweets-snacks",
  "coffee-tea",
  "soft-drinks",
  "alcohol",
  "meat-poultry",
  "fish-seafood",
  "deli",
  "ready-meals",
  "dairy-eggs",
  "frozen",
  "pets",
  "baby",
  "health",
  "personal-care",
  "makeup-fragrance",
  "cleaning-paper",
  "kitchen-dining",
  "home-decor-party",
  "diy-garden-electrical",
  "electronics-appliances",
  "toys-school-hobby",
  "clothing-accessories",
  "tobacco-press",
  "auto-fuel",
];

const KNOWN = new Set<string>(DEFAULT_AISLE_ORDER);

export function isAisleId(id: string | null | undefined): id is AisleId {
  return id != null && KNOWN.has(id);
}

/** A list's saved order with ids the app no longer knows dropped, and aisles added since appended in default order. */
export function walkOrder(saved: readonly string[] | null): AisleId[] {
  const kept = [...new Set(saved ?? [])].filter(isAisleId);
  const placed = new Set<string>(kept);

  return [...kept, ...DEFAULT_AISLE_ORDER.filter((id) => !placed.has(id))];
}
