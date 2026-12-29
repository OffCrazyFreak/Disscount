import { useTranslations } from "next-intl";

import Breadcrumbs from "@/components/custom/common/display/breadcrumbs";
import { isAisleId } from "@/lib/aisles/aisle-order";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

interface IOpeningBreadcrumbsProps {
  product: ProductResponse;
}

/** Without the product's type, whose name only the server has. */
export default function OpeningBreadcrumbs({
  product,
}: IOpeningBreadcrumbsProps) {
  const t = useTranslations("shell.nav");
  const tAisles = useTranslations("aisles");
  const { aisle_id: aisle } = product;

  return (
    <Breadcrumbs
      label=""
      items={[
        { label: t("home") },
        { label: t("products") },
        ...(isAisleId(aisle) ? [{ label: tAisles(aisle) }] : []),
        { label: product.name || product.ean },
      ]}
    />
  );
}
