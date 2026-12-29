"use client";

import { useTranslations } from "next-intl";

import AisleGroupHeader from "@/components/custom/aisles/aisle-group-header";
import { Card } from "@/components/ui/card";
import ShoppingListItemRows, {
  type IShoppingListItemRowsProps,
} from "@/features/shopping-lists/detail/components/items/shopping-list-item-rows";
import { walkOrder } from "@/lib/aisles/aisle-order";
import { groupByAisle } from "@/lib/aisles/group-by-aisle";
import type { ShoppingListItemDto } from "@/lib/api/types";

interface IShoppingListAisleGroupsProps {
  /** Already in the order each group shows them. */
  items: ShoppingListItemDto[];
  aisleOrder: string[] | null;
  itemAisles: Record<string, string>;
  rowProps: Omit<IShoppingListItemRowsProps, "items">;
}

export default function ShoppingListAisleGroups({
  items,
  aisleOrder,
  itemAisles,
  rowProps,
}: IShoppingListAisleGroupsProps) {
  const t = useTranslations("shoppingListDetail.groups");

  const groups = groupByAisle(
    items,
    (item) => itemAisles[item.id],
    walkOrder(aisleOrder),
  );

  return groups.map((group) => (
    <Card key={group.aisleId ?? "other"} className="p-4">
      <AisleGroupHeader
        aisleId={group.aisleId}
        summary={t("aisleSummary", {
          bought: group.items.filter((item) => item.isChecked).length,
          count: group.items.length,
        })}
      />
      <ShoppingListItemRows {...rowProps} items={group.items} />
    </Card>
  ));
}
