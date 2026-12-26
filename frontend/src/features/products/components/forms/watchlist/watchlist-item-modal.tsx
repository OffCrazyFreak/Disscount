"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Eye, TriangleAlert } from "lucide-react";
import { useFormState } from "react-hook-form";

import EyePen from "@/components/custom/icons/eye-pen";

import { ModalShell } from "@/components/custom/modal/modal-shell";
import { Form } from "@/components/ui/form";
import RemoveIconButton from "@/components/custom/common/controls/remove-icon-button";
import { WatchType } from "@/lib/api";
import cijeneService from "@/lib/cijene-api";
import { closeModalUrl } from "@/lib/modal/modal-navigation";
import type { WatchTypeParam } from "@/lib/modal/modal-registry";
import ProductModalBody from "@/features/products/components/forms/product-modal-body";
import ProductInfoDisplay from "@/features/products/components/info/product-info-display";
import { Banner } from "@/components/custom/common/feedback/banner";
import {
  getAveragePrice,
  getMinPrice,
} from "@/features/products/utils/product-utils";
import WatchlistTypePicker from "@/features/products/components/forms/watchlist/watchlist-type-picker";
import FormRootError from "@/components/custom/common/feedback/form-root-error";
import WatchlistPushSwitch from "@/features/products/components/forms/watchlist/watchlist-push-switch";
import WatchlistThresholdInput from "@/features/products/components/forms/watchlist/watchlist-threshold-input";
import { useWatchlistItemForm } from "@/features/products/hooks/use-watchlist-item-form";
import { useFormDraft } from "@/hooks/state/use-form-draft";
import type { WatchlistItemDto } from "@/lib/api/schemas/lists/watchlist";

interface IWatchlistItemModalProps {
  open: boolean;
  ean: string;
  watchType?: WatchTypeParam;
}

function toWatchType(param: WatchTypeParam | undefined): WatchType {
  return param === "absolute" ? WatchType.absolute : WatchType.percentage;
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

export default function WatchlistItemModal({
  open,
  ean,
  watchType,
}: IWatchlistItemModalProps) {
  const t = useTranslations("products");
  const productQuery = cijeneService.useGetProductByEan({ ean });
  const product = productQuery.data;

  const avgPrice = product ? (getAveragePrice(product) ?? 0) : 0;
  const minPrice = product ? (getMinPrice(product) ?? 0) : 0;

  const {
    form,
    draftKey,
    existingItems,
    existingItemForType,
    isCheckingWatchlist,
    isFormValid,
    isEdited,
    isEditedInAnyMode,
    hasSavableChange,
    resetForm,
    onSubmit,
    onRemove,
  } = useWatchlistItemForm(open, ean, avgPrice, toWatchType(watchType));
  const { errors } = useFormState({ control: form.control });

  const { clearDraft } = useFormDraft({
    draftKey,
    form,
    enabled: open && !isCheckingWatchlist,
    // Never drafted because the opening button sets the mode; numbers are drafted per mode.
    exclude: ["watchType"],
  });

  // Stays mounted between opens, so the URL's type must sync on change too.
  useEffect(() => {
    if (!open || !watchType) return;
    form.setValue("watchType", toWatchType(watchType));
  }, [open, watchType, form]);

  const alertMessage = buildAlertMessage(existingItems, t);

  return (
    <ModalShell
      open={open}
      onOpenChange={(isOpen) => !isOpen && closeModalUrl()}
      title={t("watchlistModal.title")}
      description={t("watchlistModal.description")}
      srOnlyDescription
      dirty={isEdited}
      formId="watchlist-form"
      submitLabel={
        existingItemForType
          ? t("watchlistModal.save")
          : t("watchlistModal.track")
      }
      // EyePen so editing an existing alert is marked the same way here as on the product row that opened this.
      submitIcon={existingItemForType ? EyePen : Eye}
      submitDisabled={
        isCheckingWatchlist || !product || (isFormValid && !hasSavableChange)
      }
      submitIncomplete={!isFormValid}
      cancelLabel={t("watchlistModal.cancel")}
      resetLabel={t("watchlistModal.reset")}
      // Compares both modes, including the one off screen, because reset puts both back.
      resetDisabled={!isEditedInAnyMode}
      onReset={() => {
        clearDraft();
        resetForm();
      }}
    >
      <ProductModalBody
        isLoading={productQuery.isLoading}
        product={product}
        notFoundText={t("watchlistModal.productNotFound")}
      >
        {(product) => (
          <div className="space-y-6">
            <ProductInfoDisplay
              product={product}
              enableActionButtons={false}
              action={
                existingItems.length > 0 ? (
                  <RemoveIconButton
                    label={t("watchlistModal.removeFromWatchlist")}
                    onClick={onRemove}
                    disabled={isCheckingWatchlist}
                  />
                ) : undefined
              }
            />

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
          </div>
        )}
      </ProductModalBody>
    </ModalShell>
  );
}
