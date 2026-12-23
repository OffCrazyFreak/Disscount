"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { MultiSelectGroup } from "@/components/custom/form/multi-select/multi-select";
import { useMultiSelectContext } from "@/components/custom/form/multi-select/multi-select-context";
import { Button } from "@/components/ui/button";
import FacetOption from "@/features/products/components/filters/facet-option";
import type { AisleOption } from "@/lib/cijene-api/schemas";
import { cn } from "@/lib/utils";

interface ICategoryFacetOptionsProps {
  /** Most matches first */
  aisles: AisleOption[];
}

/** The aisles with their types folded under them; the first is open, and typing looks through every type. */
export default function CategoryFacetOptions({
  aisles,
}: ICategoryFacetOptionsProps) {
  const t = useTranslations("products");
  const { searchValue, selectedValues } = useMultiSelectContext();
  const [toggled, setToggled] = useState<Record<string, boolean>>({});

  const isSearching = searchValue.trim() !== "";

  function isOpen(aisle: AisleOption, index: number): boolean {
    return (
      toggled[aisle.value] ??
      (index === 0 ||
        aisle.types.some((type) => selectedValues.has(type.value)))
    );
  }

  return (
    // cmdk moves rows while it ranks a search and never moves them back, so each mode mounts its own list.
    <MultiSelectGroup key={isSearching ? "search" : "aisles"}>
      {aisles.map((aisle, index) => {
        const open = isSearching || isOpen(aisle, index);

        return [
          <div key={aisle.value} className="flex items-center">
            {!isSearching && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-expanded={open}
                aria-label={t("facets.categories.showTypes", {
                  aisle: aisle.name,
                })}
                className={cn(
                  "size-8 shrink-0",
                  aisle.types.length === 0 && "invisible",
                )}
                // cmdk's root takes Enter to pick the highlighted option, which would beat the button's own click.
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.stopPropagation();
                }}
                onClick={() => setToggled({ ...toggled, [aisle.value]: !open })}
              >
                <ChevronRight
                  aria-hidden="true"
                  className={cn("transition-transform", open && "rotate-90")}
                />
              </Button>
            )}

            <FacetOption
              value={aisle.value}
              label={aisle.name}
              count={aisle.count}
              isSelected={selectedValues.has(aisle.value)}
              className="min-w-0 flex-1 pl-0"
              labelClassName="font-semibold"
            />
          </div>,
          ...(open ? aisle.types : []).map((type) => (
            <FacetOption
              key={type.value}
              value={type.value}
              label={type.name}
              count={type.count}
              isSelected={selectedValues.has(type.value)}
              className={cn(!isSearching && "pl-10")}
            />
          )),
        ];
      })}
    </MultiSelectGroup>
  );
}
