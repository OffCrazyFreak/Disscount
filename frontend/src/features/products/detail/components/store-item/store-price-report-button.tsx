import { useLocale, useTranslations } from "next-intl";
import { Flag } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { ProductResponse, StorePrice } from "@/lib/cijene-api/schemas";
import { openContactDraft } from "@/lib/modal/open-contact-draft";
import { getStorePrice } from "@/features/products/detail/components/store-item/get-store-price";
import { getChainLabel, getLocationLabel } from "@/utils/format/labels";
import { formatDate } from "@/utils/format/strings";
import { formatPrice } from "@/utils/price/price";

// The contact form refuses anything longer.
const SUBJECT_MAX = 255;
const MESSAGE_MAX = 5000;

interface IStorePriceReportButtonProps {
  price: StorePrice;
  product: ProductResponse;
}

export default function StorePriceReportButton({
  price,
  product,
}: IStorePriceReportButtonProps) {
  const t = useTranslations("productDetail.priceReport");
  const locale = useLocale();
  const shown = getStorePrice(price);

  if (shown == null) return null;

  const name = product.name ?? product.ean;
  const place = [price.store.address, getLocationLabel(price.store.city)]
    .filter(Boolean)
    .join(", ");
  const store = [getChainLabel(price.chain), place].filter(Boolean).join(", ");

  function report(shownPrice: number) {
    openContactDraft({
      subject: t("subject", { product: name }).slice(0, SUBJECT_MAX),
      message: t("message", {
        product: name,
        ean: product.ean,
        store,
        id: `${price.chain}:${price.store.code}`,
        price: formatPrice(shownPrice, locale),
        date: formatDate(price.price_date, locale),
      }).slice(0, MESSAGE_MAX),
    });
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="outline"
          className="size-8 shrink-0 text-gray-500"
          aria-label={t("label", { store })}
          onClick={() => report(shown)}
        >
          <Flag aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent variant="neutral" className="px-2 py-1 text-xs">
        {t("tooltip")}
      </TooltipContent>
    </Tooltip>
  );
}
