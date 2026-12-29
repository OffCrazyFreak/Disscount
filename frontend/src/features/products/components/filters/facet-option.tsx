"use client";

import { useTranslations } from "next-intl";

import { MultiSelectItem } from "@/components/custom/form/multi-select/multi-select";
import { cn } from "@/lib/utils";

interface IFacetOptionProps {
  value: string;
  label: string;
  /** Unknown before a search, when the option lists no count */
  count?: number;
  isSelected: boolean;
  className?: string;
  labelClassName?: string;
}

export default function FacetOption({
  value,
  label,
  count,
  isSelected,
  className,
  labelClassName,
}: IFacetOptionProps) {
  const t = useTranslations("products");

  return (
    <MultiSelectItem
      value={value}
      badgeLabel={label}
      // The value is a code or an id, so the visible label must be a keyword or it cannot be searched for.
      keywords={[label]}
      // A selected option at zero stays enabled so it can still be removed.
      disabled={count === 0 && !isSelected}
      className={className}
    >
      <span className="flex w-full items-center justify-between gap-2">
        <span className={cn(labelClassName)}>{label}</span>
        {count !== undefined && (
          <span className="text-muted-foreground">
            {t("facets.count", { count })}
          </span>
        )}
      </span>
    </MultiSelectItem>
  );
}
