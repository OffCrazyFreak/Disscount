import { z } from "zod";

import {
  parseThreshold,
  watchlistLimits,
} from "@/features/products/utils/watchlist-thresholds";

import { WatchType } from "@/lib/api";

// One field per mode because they are saved as separate entries, so switching keeps an in-progress edit of the other.
export function thresholdField(
  watchType: WatchType,
): "percentageValue" | "absoluteValue" {
  return watchType === WatchType.absolute ? "absoluteValue" : "percentageValue";
}

const valuesSchema = z.object({
  watchType: z.enum(WatchType),
  percentageValue: z.string(),
  absoluteValue: z.string(),
});

export type WatchlistFormData = z.infer<typeof valuesSchema>;

function rangeProblem(watchType: WatchType, value: number) {
  if (watchType === WatchType.percentage) {
    return "products.validation.percentageRange";
  }

  // Inside the range the text states, so only the product's price can have refused it.
  return value >= 0.1 && value <= 999
    ? "products.validation.savingOverPrice"
    : "products.validation.absoluteRange";
}

// Strings in form state for free typing; the schema owns parsing and range.
export function watchlistFormSchema(avgPrice: number) {
  return valuesSchema.superRefine((data, ctx) => {
    // Only the selected mode is submitted, so an unfinished number in the other must not hold the form invalid.
    const path = thresholdField(data.watchType);
    const value = parseThreshold(data[path]);

    if (!Number.isFinite(value)) {
      ctx.addIssue({
        code: "custom",
        path: [path],
        message: "products.validation.thresholdInvalid",
      });
      return;
    }

    // The range messages state 1 to 99 and 0.1 to 999 themselves; keep them equal to watchlistLimits.
    const { min, max } = watchlistLimits(data.watchType, avgPrice);
    if (value < min || value > max) {
      ctx.addIssue({
        code: "custom",
        path: [path],
        message: rangeProblem(data.watchType, value),
      });
    }
  });
}
