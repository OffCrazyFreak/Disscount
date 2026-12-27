"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Eye } from "lucide-react";

import EyePen from "@/components/custom/icons/eye-pen";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import { ModalShell } from "@/components/custom/modal/modal-shell";
import RemoveIconButton from "@/components/custom/common/controls/remove-icon-button";
import { WatchType } from "@/lib/api";
import { useProductOrNearby } from "@/lib/cijene-api/nearby/use-product-or-nearby";
import { closeModalUrl } from "@/lib/modal/modal-navigation";
import type { WatchTypeParam } from "@/lib/modal/modal-registry";
import ProductModalBody from "@/features/products/components/forms/product-modal-body";
import ProductInfoDisplay from "@/features/products/components/info/product-info-display";
import {
  getAveragePrice,
  getMinPrice,
} from "@/features/products/utils/product-utils";
import WatchlistForm from "@/features/products/components/forms/watchlist/watchlist-form";
import { useWatchlistItemForm } from "@/features/products/hooks/use-watchlist-item-form";
import { useFormDraft } from "@/hooks/state/use-form-draft";

interface IWatchlistItemModalProps {
  open: boolean;
  ean: string;
  watchType?: WatchTypeParam;
}

function toWatchType(param: WatchTypeParam | undefined): WatchType {
  return param === "absolute" ? WatchType.absolute : WatchType.percentage;
}

export default function WatchlistItemModal({
  open,
  ean,
  watchType,
}: IWatchlistItemModalProps) {
  const t = useTranslations("products");
  const productQuery = useProductOrNearby(ean);
  const product = productQuery.data;
  // The watch needs only the barcode, so it can be queued for a product this phone cannot show.
  const isUnreachable = productQuery.hasFailed && !productQuery.isLoading;

  const avgPrice = product ? (getAveragePrice(product) ?? 0) : 0;
  const minPrice = product ? (getMinPrice(product) ?? 0) : 0;

  const {
    form,
    draftKey,
    existingItems,
    existingItemForType,
    isCheckingWatchlist,
    haveWatchesFailed,
    isFormValid,
    isEdited,
    isEditedInAnyMode,
    hasSavableChange,
    resetForm,
    onSubmit,
    onRemove,
  } = useWatchlistItemForm(open, ean, avgPrice, toWatchType(watchType));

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

  const removeButton =
    existingItems.length > 0 ? (
      <RemoveIconButton
        label={t("watchlistModal.removeFromWatchlist")}
        onClick={onRemove}
        disabled={isCheckingWatchlist}
      />
    ) : undefined;

  const thresholdForm = (
    <>
      {haveWatchesFailed && (
        <LoadFailedLine message={t("watchlistModal.watchLoadFailed")} />
      )}
      <WatchlistForm
        form={form}
        onSubmit={onSubmit}
        existingItems={existingItems}
        existingItemForType={existingItemForType}
        isCheckingWatchlist={isCheckingWatchlist}
        minPrice={minPrice}
        avgPrice={avgPrice}
      />
    </>
  );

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
        isCheckingWatchlist ||
        (!product && !isUnreachable) ||
        (isFormValid && !hasSavableChange)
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
      {isUnreachable ? (
        <div className="space-y-6">
          {removeButton && (
            <div className="flex justify-end">{removeButton}</div>
          )}
          {thresholdForm}
        </div>
      ) : (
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
                action={removeButton}
              />

              {thresholdForm}
            </div>
          )}
        </ProductModalBody>
      )}
    </ModalShell>
  );
}
