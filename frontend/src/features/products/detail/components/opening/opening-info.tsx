import { ChevronLeft } from "lucide-react";

import { buttonVariants } from "@/components/ui/button";
import ProductNameLines from "@/features/products/components/info/product-name-lines";
import ProductOverview from "@/features/products/components/info/product-overview";
import OpeningActionIcons from "@/features/products/detail/components/opening/opening-action-icons";
import OpeningPhoto from "@/features/products/detail/components/opening/opening-photo";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

interface IOpeningInfoProps {
  product: ProductResponse;
}

/** Looks like ProductInfoDisplay, without the controls that nobody can use yet. */
export default function OpeningInfo({ product }: IOpeningInfoProps) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-1 items-center gap-4">
          <span className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <ChevronLeft />
          </span>

          <ProductNameLines product={product} as="p" />
        </div>

        <OpeningActionIcons ean={product.ean} />
      </div>

      <ProductOverview
        product={product}
        photo={(className) => (
          <OpeningPhoto ean={product.ean} className={className} />
        )}
      />
    </div>
  );
}
