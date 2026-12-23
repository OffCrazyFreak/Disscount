"use client";

import {
  MultiSelect,
  MultiSelectContent,
  MultiSelectGroup,
  MultiSelectTrigger,
  MultiSelectValue,
} from "@/components/custom/form/multi-select/multi-select";
import CategoryFacetOptions from "@/features/products/components/filters/category-facet-options";
import FacetOption from "@/features/products/components/filters/facet-option";
import { cn } from "@/lib/utils";
import type { IFacetSelect } from "@/features/products/hooks/filters/use-product-facets";

interface IFacetMultiSelectProps {
  facet: IFacetSelect;
  /** Names the control for screen readers, e.g. "Trgovine" */
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyMessage: string;
  onValuesChange: (values: string[]) => void;
  getLabel?: (value: string) => string;
  className?: string;
}

export default function FacetMultiSelect({
  facet,
  label,
  placeholder,
  searchPlaceholder,
  emptyMessage,
  onValuesChange,
  getLabel,
  className,
}: IFacetMultiSelectProps) {
  return (
    <MultiSelect values={facet.selected} onValuesChange={onValuesChange}>
      <MultiSelectTrigger
        aria-label={label}
        className={cn("w-full bg-popover", className)}
        disabled={facet.disabled}
      >
        <MultiSelectValue placeholder={placeholder} />
      </MultiSelectTrigger>

      <MultiSelectContent
        search={{ placeholder: searchPlaceholder, emptyMessage }}
      >
        {facet.aisles ? (
          <CategoryFacetOptions aisles={facet.aisles} picked={facet.selected} />
        ) : (
          <MultiSelectGroup>
            {facet.options.map((value) => (
              <FacetOption
                key={value}
                value={value}
                label={getLabel?.(value) ?? value}
                count={facet.counts?.[value]}
                isSelected={facet.selected.includes(value)}
              />
            ))}
          </MultiSelectGroup>
        )}
      </MultiSelectContent>
    </MultiSelect>
  );
}
