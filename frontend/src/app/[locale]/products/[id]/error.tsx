"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useIsRestoring, useQueryClient } from "@tanstack/react-query";

import RouteError from "@/app/[locale]/error";
import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import SavedProductClient from "@/features/products/detail/components/saved-product-client";
import { handleBoundaryError } from "@/lib/handle-boundary-error";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";

interface IProductRouteErrorProps {
  error: unknown;
  retry: () => void;
}

/** A price API outage still answers crawlers with a 5xx, while a shopper who saved this product keeps seeing it. */
export default function ProductRouteError({
  error,
  retry,
}: IProductRouteErrorProps) {
  const { id } = useParams<{ id: string }>();
  const isRestoring = useIsRestoring();
  const hasSavedProduct =
    useQueryClient().getQueryData(CIJENE_QUERY_KEYS.productByEan(id)) !==
    undefined;
  const showsSavedProduct = !isRestoring && hasSavedProduct;

  // RouteError reports its own error, so this covers only the saved product view.
  useEffect(() => {
    if (showsSavedProduct) handleBoundaryError(error);
  }, [error, showsSavedProduct]);

  if (isRestoring) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (!hasSavedProduct) return <RouteError error={error} retry={retry} />;

  return <SavedProductClient ean={id} />;
}
