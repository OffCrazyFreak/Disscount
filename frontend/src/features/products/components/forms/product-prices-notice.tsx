import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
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
    return <LoadFailedLine message={t("pricesUnavailableTitle")} />;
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
