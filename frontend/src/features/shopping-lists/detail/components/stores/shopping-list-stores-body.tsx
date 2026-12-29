import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import LoadFailedLine from "@/components/custom/common/feedback/load-failed-line";

interface IShoppingListStoresBodyProps {
  isLoading: boolean;
  hasItems: boolean;
  hasActiveItems: boolean;
  /** Some prices did not load; the chains found without them still show */
  hasError: boolean;
  hasChains: boolean;
  children: ReactNode;
}

function storesMessageKey(
  hasItems: boolean,
  hasActiveItems: boolean,
  hasChains: boolean,
) {
  if (!hasItems) return "stores.noItems";
  if (!hasActiveItems) return "stores.allChecked";
  if (!hasChains) return "stores.noPrices";
  return null;
}

export default function ShoppingListStoresBody({
  isLoading,
  hasItems,
  hasActiveItems,
  hasError,
  hasChains,
  children,
}: IShoppingListStoresBodyProps) {
  const t = useTranslations("shoppingListDetail");

  if (isLoading)
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );

  const messageKey = storesMessageKey(hasItems, hasActiveItems, hasChains);

  if (hasError && messageKey === "stores.noPrices")
    return <LoadFailedLine message={t("stores.loadError")} />;

  if (messageKey)
    return <p className="p-2 text-gray-600 text-center">{t(messageKey)}</p>;

  return children;
}
