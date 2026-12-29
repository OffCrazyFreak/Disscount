import { useTranslations } from "next-intl";
import { PackageX } from "lucide-react";

import { Banner } from "@/components/custom/common/feedback/banner";
import PriceHistory from "@/features/products/detail/components/price-history/price-history-base";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

interface IProductNotOfferedProps {
  product: ProductResponse;
}

/** Stands in for the store and history tabs, as an empty store list would be the first thing a visitor sees. */
export default function ProductNotOffered({
  product,
}: IProductNotOfferedProps) {
  const t = useTranslations("productDetail.notOffered");
  const tSections = useTranslations("common.sectionNav");
  const historyHeading = tSections("priceHistory");

  return (
    <>
      <Banner variant="warningSoft" icon={PackageX}>
        <p className="font-bold">{t("title")}</p>
        <p>{t("description")}</p>
      </Banner>

      <section className="space-y-2">
        <h2 className="text-xl font-semibold">{historyHeading}</h2>
        <PriceHistory key={product.ean} product={product} />
      </section>
    </>
  );
}
