import type { ReactNode } from "react";

import LoadFailed from "@/components/custom/common/feedback/load-failed";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

interface IProductModalBodyProps {
  isLoading: boolean;
  hasFailed?: boolean;
  product: ProductResponse | undefined;
  notFoundText: string;
  children: (product: ProductResponse) => ReactNode;
}

export default function ProductModalBody({
  isLoading,
  hasFailed = false,
  product,
  notFoundText,
  children,
}: IProductModalBodyProps) {
  if (isLoading) return <Skeleton className="h-24 w-full" />;

  if (hasFailed) return <LoadFailed />;

  if (!product) {
    return <p className="text-sm text-muted-foreground">{notFoundText}</p>;
  }

  return children(product);
}
