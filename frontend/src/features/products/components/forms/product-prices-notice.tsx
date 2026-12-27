import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import { Banner } from "@/components/custom/common/feedback/banner";

interface IProductPricesNoticeProps {
  hasFailed: boolean;
  isPartial: boolean;
}

export default function ProductPricesNotice({
  hasFailed,
  isPartial,
}: IProductPricesNoticeProps) {
  const t = useTranslations("products.actionsSheet");

  if (hasFailed) {
    return (
      <Banner
        role="status"
        variant="destructiveSoft"
        icon={TriangleAlert}
        title={t("pricesUnavailableTitle")}
        text={t("pricesUnavailableText")}
      />
    );
  }

  if (!isPartial) return null;

  return (
    <Banner
      role="status"
      variant="warningSoft"
      icon={TriangleAlert}
      title={t("partialPricesTitle")}
      text={t("partialPricesText")}
    />
  );
}
