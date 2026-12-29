"use client";

import { useRouter } from "@/i18n/navigation";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import ResponsiveLabel from "@/components/custom/common/display/responsive-label";
import { useUser } from "@/context/user-context";
import { shoppingListService } from "@/lib/api";
import { countEvent } from "@/lib/analytics/count-event";
import { pickShop } from "@/features/watchlist/utils/pick-shop";
import type { IWatchedItem } from "@/lib/watchlist/watchlist-types";
import { formatDate } from "@/utils/format/strings";

interface ICreateDiscountedListButtonProps {
  items: IWatchedItem[];
  /** The shop the person came for, which then keeps every product on offer there. */
  tappedShop: string | null;
  /** Prices are still resolving, so the discounted set is not final yet */
  isLoading?: boolean;
}

export default function CreateDiscountedListButton({
  items,
  tappedShop,
  isLoading = false,
}: ICreateDiscountedListButtonProps) {
  const t = useTranslations("watchlist");
  const locale = useLocale();
  const router = useRouter();
  const { hasRememberedAccount } = useUser();
  const [isCreating, setIsCreating] = useState(false);

  // By offer, so a product watched under an old and a new barcode is added once.
  const addable = new Map(
    items.flatMap(({ product, offer }) =>
      product && offer
        ? [[offer.id, { product, chain: pickShop(offer, tappedShop) }]]
        : [],
    ),
  );

  const actionLabel = t("createList.label");
  const buttonText = actionLabel;
  // The list is sent directly, not through the queue, which would wait for the first session check.
  const isDisabled =
    isCreating || isLoading || hasRememberedAccount || addable.size === 0;

  async function handleCreateDiscountedList() {
    if (isDisabled) {
      return;
    }

    try {
      setIsCreating(true);

      const today = formatDate(new Date().toISOString(), locale);

      const createdList = await shoppingListService.createShoppingList({
        title: t("createList.listTitle", { date: today }),
      });

      const createItemResults = await Promise.allSettled(
        [...addable.values()].map(({ product, chain }) =>
          shoppingListService.addItemToShoppingList(createdList.id, {
            ean: product.ean,
            name: product.name || product.ean,
            brand: product.brand || null,
            quantity: product.quantity || null,
            unit: product.unit || null,
            amount: 1,
            isChecked: false,
            chainCode: chain,
            avgPrice: null,
            storePrice: null,
          }),
        ),
      );

      const failedAdds = createItemResults.filter(
        (result) => result.status === "rejected",
      );

      if (failedAdds.length > 0) {
        try {
          await shoppingListService.deleteShoppingList(createdList.id);

          toast.error(t("createList.addFailedRemoved"));
        } catch {
          toast.error(t("createList.addFailedKept"));

          router.push(`/shopping-lists/${createdList.id}`);
        }

        return;
      }

      if (tappedShop) countEvent("bell-list-made");
      toast.success(t("createList.success"));
      router.push(`/shopping-lists/${createdList.id}`);
    } catch {
      toast.error(t("createList.createError"));
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        effect="expandIcon"
        onClick={handleCreateDiscountedList}
        icon={Sparkles}
        iconPlacement="left"
        disabled={isDisabled}
        loading={isCreating}
        loadingText={t("createList.loading")}
      >
        <ResponsiveLabel full={buttonText} short={t("createList.short")} />

        {/* Visual only, or the label re-announces on every change; explicit margin as expandIcon zeroes the gap. */}
        <span aria-hidden="true" className="ml-1">
          {`(${addable.size})`}
        </span>
      </Button>

      {/* Outside the button so a polite region announces the count alone. */}
      <span aria-live="polite" className="sr-only">
        {t("createList.productCount", { count: addable.size })}
      </span>
    </>
  );
}
