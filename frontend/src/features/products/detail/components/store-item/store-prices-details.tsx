import { useTranslations } from "next-intl";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";
import type { ProductResponse, StorePrice } from "@/lib/cijene-api/schemas";
import StorePricesTable from "@/features/products/detail/components/store-item/store-prices-table";

export type StorePricesStatus = "pending" | "error" | "offline" | "success";

interface IStorePricesDetailsProps {
  storePrices: StorePrice[];
  status: StorePricesStatus;
  product: ProductResponse;
}

export default function StorePricesDetails({
  storePrices,
  status,
  product,
}: IStorePricesDetailsProps) {
  const t = useTranslations("productDetail.chains");

  if (status === "pending") {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (status === "error") {
    return <LoadFailedLine message={t("loadError")} />;
  }

  if (status === "offline") {
    return <p className="p-2 text-gray-600 text-center">{t("offline")}</p>;
  }

  return <StorePricesTable storePrices={storePrices} product={product} />;
}
