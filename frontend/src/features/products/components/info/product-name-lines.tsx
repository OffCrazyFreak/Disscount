import { useTranslations } from "next-intl";

import { getMostFrequentCategory } from "@/features/products/utils/product-utils";
import type { ProductResponse } from "@/lib/cijene-api/schemas";

interface IProductNameLinesProps {
  product: ProductResponse;
  as: "h1" | "h3" | "p";
}

export default function ProductNameLines({
  product,
  as: Name,
}: IProductNameLinesProps) {
  const t = useTranslations("products.productInfo");
  const category = getMostFrequentCategory(product);

  return (
    <div className="text-pretty">
      <Name lang={product.name ? "hr" : undefined} className="font-bold">
        {product.name || t("unknown")}
      </Name>

      {category && (
        <p lang="hr" className="text-sm text-gray-500">
          {category}
        </p>
      )}
    </div>
  );
}
