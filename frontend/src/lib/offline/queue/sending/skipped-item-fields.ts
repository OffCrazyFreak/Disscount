import type {
  ShoppingListItemDto,
  ShoppingListItemPatchRequest,
} from "@/lib/api/types";
import { canonicalProductId } from "@/utils/links/product-id";

const editable = [
  "name",
  "amount",
  "quantity",
  "unit",
  "brand",
  "ean",
] as const;

export interface ISkippedItemFields {
  saved: ShoppingListItemDto;
  fields: (typeof editable)[number][];
}

/** Shopping access accepts the tick and its prices even when editing the item is no longer allowed. */
export function skippedItemFields(
  requested: ShoppingListItemPatchRequest,
  saved: ShoppingListItemDto,
): ISkippedItemFields | undefined {
  const fields = editable.filter((field) => {
    const value = requested[field];
    if (value === undefined) return false;
    if (field === "ean") {
      const code = requested.ean?.trim();
      return !!code && canonicalProductId(code) !== saved.ean;
    }
    if (field === "name") return requested.name?.trim() !== saved.name;
    return value !== saved[field];
  });
  return fields.length ? { saved, fields } : undefined;
}
