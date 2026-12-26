"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ItemGrouping } from "@/typings/local-storage";

const GROUPINGS: readonly ItemGrouping[] = ["name", "store", "aisle"];

interface IShoppingListViewPickerProps {
  grouping: ItemGrouping;
  onChange: (grouping: ItemGrouping) => void;
}

export default function ShoppingListViewPicker({
  grouping,
  onChange,
}: IShoppingListViewPickerProps) {
  const t = useTranslations("shoppingListDetail.groups");

  function pick(value: string) {
    const next = GROUPINGS.find((option) => option === value);
    if (next) onChange(next);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          {t("viewTrigger", { view: t(`views.${grouping}`) })}
          <ChevronDown aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={grouping} onValueChange={pick}>
          {GROUPINGS.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {t(`views.${option}`)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
