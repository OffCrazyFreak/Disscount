"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { MultiSelectGroup } from "@/components/custom/form/multi-select/multi-select";
import { useMultiSelectContext } from "@/components/custom/form/multi-select/multi-select-context";
import { Button } from "@/components/ui/button";
import FacetOption from "@/features/products/components/filters/facet-option";
import type { AisleId } from "@/lib/aisles/aisle-order";
import type { AisleOption } from "@/lib/cijene-api/schemas";
import {
  aisleOfValue,
  isTypeValue,
} from "@/lib/cijene-api/utils/category-values";
import { cn } from "@/lib/utils";

interface ICategoryFacetOptionsProps {
  /** Most matches first */
  aisles: AisleOption[];
  picked: string[];
}

/** The aisles that open by themselves: the first one, and any holding a picked type. */
function openedBy(aisles: AisleOption[], picked: string[]): string[] {
  return [
    ...aisles.slice(0, 1).map(({ value }) => value),
    ...picked.filter(isTypeValue),
  ];
}

/** The aisles with their types folded under them; the first is open, and typing looks through every type. */
export default function CategoryFacetOptions({
  aisles,
  picked,
}: ICategoryFacetOptionsProps) {
  const t = useTranslations("products");
  const tAisles = useTranslations("aisles");
  const { searchValue } = useMultiSelectContext();
  const openers = openedBy(aisles, picked);
  const [lastOpeners, setLastOpeners] = useState<string[]>([]);
  const [openAisles, setOpenAisles] = useState(new Set<string>());

  // Only a new opener unfolds an aisle, so unticking a type never folds the list under the pointer.
  if (openers.join() !== lastOpeners.join()) {
    const added = openers.filter((value) => !lastOpeners.includes(value));

    setLastOpeners(openers);
    setOpenAisles(new Set([...openAisles, ...added.map(aisleOfValue)]));
  }

  const isSearching = searchValue.trim() !== "";

  function toggle(aisle: string) {
    const next = new Set(openAisles);
    if (!next.delete(aisle)) next.add(aisle);

    setOpenAisles(next);
  }

  // Before the counts arrive, or without a search, a pick is still listed so it can be read and removed.
  const listed = new Set(
    aisles.flatMap(({ value, types }) => [
      value,
      ...types.map((type) => type.value),
    ]),
  );
  // Type names come with the counts, so until then a type is named by its aisle, marked as one of its types.
  function unlistedLabel(value: string): string {
    const aisle = tAisles(aisleOfValue(value) as AisleId);

    return isTypeValue(value)
      ? t("facets.categories.pickedType", { aisle })
      : aisle;
  }

  const unlisted = picked.filter((value) => !listed.has(value));

  return (
    // cmdk moves rows while it ranks a search and never moves them back, so each mode mounts its own list.
    <MultiSelectGroup key={isSearching ? "search" : "aisles"}>
      {unlisted.map((value) => (
        <FacetOption
          key={value}
          value={value}
          label={unlistedLabel(value)}
          isSelected
        />
      ))}

      {aisles.map((aisle) => {
        const open = isSearching || openAisles.has(aisle.value);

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
                onClick={() => toggle(aisle.value)}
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
              isSelected={picked.includes(aisle.value)}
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
              isSelected={picked.includes(type.value)}
              className={cn(!isSearching && "pl-10")}
            />
          )),
        ];
      })}
    </MultiSelectGroup>
  );
}
