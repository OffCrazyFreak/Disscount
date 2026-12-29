"use client";

import BlockLoadingSpinner from "@/components/custom/common/feedback/block-loading-spinner";
import RouteErrorCard from "@/components/custom/common/feedback/route-error-card";
import { useRetryLoadedAhead } from "@/hooks/runtime/use-retry-loaded-ahead";

interface IRouteErrorProps {
  error: unknown;
  retry: () => void;
}

export default function RouteError({ error, retry }: IRouteErrorProps) {
  const isRetrying = useRetryLoadedAhead(error, retry);

  if (isRetrying) return <BlockLoadingSpinner />;

  return <RouteErrorCard error={error} retry={retry} />;
}
