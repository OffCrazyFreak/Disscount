"use client";

import { useFormContext, useWatch } from "react-hook-form";
import { useTranslations } from "next-intl";

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { StepperNumberInput } from "@/components/custom/form/stepper-number-input";
import { Skeleton } from "@/components/ui/skeleton";
import { WatchType } from "@/lib/api";
import type { WatchlistItemDto } from "@/lib/api/schemas/lists/watchlist";
import {
  thresholdField,
  WatchlistFormData,
} from "@/features/products/typings/watchlist-form";
import {
  parseThreshold,
  watchlistLimits,
} from "@/features/products/utils/watchlist-thresholds";

function thresholdSteps(watchType: WatchType, minPrice: number) {
  if (watchType === WatchType.percentage) return { primary: 5, secondary: 10 };
  if (minPrice < 10) return { primary: 0.5, secondary: 2 };
  return { primary: 1, secondary: 5 };
}

interface IWatchlistThresholdInputProps {
  minPrice: number;
  avgPrice: number;
  existingItemForType?: WatchlistItemDto;
  // A number shown during the fetch would be a guess that changes under the user a moment later.
  loading?: boolean;
}

export default function WatchlistThresholdInput({
  minPrice,
  avgPrice,
  existingItemForType,
  loading = false,
}: IWatchlistThresholdInputProps) {
  const t = useTranslations("products");
  const form = useFormContext<WatchlistFormData>();
  const watchType = useWatch({ control: form.control, name: "watchType" });
  // Each mode keeps its own number, so this renders whichever one is selected.
  const name = thresholdField(watchType);
  const rawValue = useWatch({ control: form.control, name });

  const { min, max } = watchlistLimits(watchType, avgPrice);
  const steps = thresholdSteps(watchType, minPrice);
  const current = parseThreshold(rawValue);

  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem required>
          <FormLabel>
            {watchType === WatchType.absolute
              ? t("threshold.labelAbsolute")
              : t("threshold.labelPercentage")}
          </FormLabel>

          {/* Outside FormControl, or its Slot would point the label at a non-labelable div. */}
          {loading ? (
            <div role="status" aria-live="polite" className="my-2">
              <Skeleton aria-hidden="true" className="h-14 w-full" />
              <span className="sr-only">{t("threshold.loading")}</span>
            </div>
          ) : (
            <FormControl>
              <StepperNumberInput
                ref={field.ref}
                name={field.name}
                onBlur={field.onBlur}
                value={field.value}
                onChange={field.onChange}
                steps={steps}
                min={min}
                max={max}
                integer={watchType === WatchType.percentage}
                placeholder={
                  watchType === WatchType.absolute
                    ? t("threshold.placeholderAbsolute")
                    : t("threshold.placeholderPercentage")
                }
              />
            </FormControl>
          )}

          {existingItemForType &&
            Number.isFinite(current) &&
            existingItemForType.thresholdValue !== current && (
              <FormDescription className="text-xs">
                {t("threshold.willUpdate", {
                  from: existingItemForType.thresholdValue,
                  to: rawValue,
                })}
              </FormDescription>
            )}

          <FormMessage />
        </FormItem>
      )}
    />
  );
}
