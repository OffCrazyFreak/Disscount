"use client";

import { useEffect } from "react";
import { useParams } from "next/navigation";
import { useIsRestoring, useQuery } from "@tanstack/react-query";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import RouteErrorCard from "@/components/custom/common/feedback/route-error-card";
import SavedProductClient from "@/features/products/detail/components/saved-product-client";
import { useRetryLoadedAhead } from "@/hooks/runtime/use-retry-loaded-ahead";
import { handleBoundaryError } from "@/lib/handle-boundary-error";
import { productByEanQueryOptions } from "@/lib/cijene-api/query-hooks";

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
  const isRetrying = useRetryLoadedAhead(error, retry);
  const isRestoring = useIsRestoring();
  // Disabled, so it only reads this device's copy; a plain cache read would stay stale under the React Compiler.
  const { data: savedProduct } = useQuery({
    ...productByEanQueryOptions({ ean: id }),
    enabled: false,
  });
  const hasSavedProduct = savedProduct !== undefined;
  const isWaiting = isRetrying || isRestoring;
  const showsSavedProduct = !isWaiting && hasSavedProduct;

  // RouteErrorCard reports its own error, so this covers only the saved product view.
  useEffect(() => {
    if (showsSavedProduct) handleBoundaryError(error);
  }, [error, showsSavedProduct]);

  if (isWaiting) {
    return (
      <div className="grid place-items-center">
        <BlockLoadingSpinner />
      </div>
    );
  }

  if (!hasSavedProduct) return <RouteErrorCard error={error} retry={retry} />;

  return <SavedProductClient ean={id} />;
}
