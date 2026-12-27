import { useTranslations } from "next-intl";
import { TriangleAlert } from "lucide-react";
import { useFormState, type UseFormReturn } from "react-hook-form";

import { Form } from "@/components/ui/form";
import { Banner } from "@/components/custom/common/feedback/banner";
import FormRootError from "@/components/custom/common/feedback/form-root-error";
import WatchlistPushSwitch from "@/features/products/components/forms/watchlist/watchlist-push-switch";
import WatchlistThresholdInput from "@/features/products/components/forms/watchlist/watchlist-threshold-input";
import WatchlistTypePicker from "@/features/products/components/forms/watchlist/watchlist-type-picker";
import type { WatchlistFormData } from "@/features/products/typings/watchlist-form";
import { WatchType } from "@/lib/api";
import type { WatchlistItemDto } from "@/lib/api/schemas/lists/watchlist";

interface IWatchlistFormProps {
  form: UseFormReturn<WatchlistFormData>;
  onSubmit: (data: WatchlistFormData) => void;
  existingItems: WatchlistItemDto[];
  existingItemForType: WatchlistItemDto | undefined;
  isCheckingWatchlist: boolean;
  minPrice: number;
  avgPrice: number;
}

function buildAlertMessage(
  items: WatchlistItemDto[],
  t: ReturnType<typeof useTranslations<"products">>,
): string | null {
  if (items.length === 0) return null;

  const percentageItem = items.find(
    (item) => item.watchType === WatchType.percentage,
  );
  const absoluteItem = items.find(
    (item) => item.watchType === WatchType.absolute,
  );

  if (percentageItem && absoluteItem) {
    return t("watchlistModal.existingBoth", {
      percentage: Math.round(percentageItem.thresholdValue),
      amount: absoluteItem.thresholdValue,
    });
  }
  if (percentageItem) {
    return t("watchlistModal.existingPercentage", {
      percentage: Math.round(percentageItem.thresholdValue),
    });
  }
  if (absoluteItem) {
    return t("watchlistModal.existingAbsolute", {
      amount: absoluteItem.thresholdValue,
    });
  }

  return null;
}

export default function WatchlistForm({
  form,
  onSubmit,
  existingItems,
  existingItemForType,
  isCheckingWatchlist,
  minPrice,
  avgPrice,
}: IWatchlistFormProps) {
  const t = useTranslations("products");
  const { errors } = useFormState({ control: form.control });
  const alertMessage = buildAlertMessage(existingItems, t);

  return (
    <Form {...form}>
      <form
        id="watchlist-form"
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
      >
        <FormRootError message={errors.root?.message} />

        <WatchlistTypePicker />

        {alertMessage && !isCheckingWatchlist && (
          <Banner
            variant="warningSoft"
            size="lg"
            icon={TriangleAlert}
            title={t("watchlistModal.existingTitle")}
            text={alertMessage}
          />
        )}

        <WatchlistThresholdInput
          minPrice={minPrice}
          avgPrice={avgPrice}
          existingItemForType={existingItemForType}
          loading={isCheckingWatchlist}
        />

        <WatchlistPushSwitch />
      </form>
    </Form>
  );
}
