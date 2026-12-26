import type { ShoppingListItemDto } from "@/lib/api/schemas/lists/shopping-list-item";
import { isSameProduct } from "@/utils/links/product-id";

// Mirrors the server's ShoppingListItemMatcher, so an add on this device raises a row the way an old POST did.
export function nameKey(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase();
}

interface IMergeEntry {
  ean?: string | null;
  name: string;
}

/** The row an add raises the amount of, same product first, since the server keeps a device-made item as sent. */
export function findMergeTarget(
  items: ShoppingListItemDto[] | undefined,
  entry: IMergeEntry,
): ShoppingListItemDto | undefined {
  const key = nameKey(entry.name);
  const rows = items ?? [];

  return (
    rows.find((item) => isSameProduct(item.ean, entry.ean)) ??
    rows.find((item) => !(entry.ean && item.ean) && nameKey(item.name) === key)
  );
}

export function mergesIntoExisting(
  items: ShoppingListItemDto[] | undefined,
  entry: IMergeEntry,
): boolean {
  return findMergeTarget(items, entry) !== undefined;
}
