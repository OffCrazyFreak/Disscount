import ProductCard from "@/components/custom/product/product-card";
import ProductUnitPriceDetails from "@/features/products/components/product-item/product-price";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { getCatalogNameLabel } from "@/utils/format/labels";

interface ICategoryProductListProps {
  products: ProductResponse[];
}

export default function CategoryProductList({
  products,
}: ICategoryProductListProps) {
  return (
    <ul className="space-y-4">
      {products.map((product) => (
        <li key={product.ean}>
          {/* A name can come in capitals too, and one list should read the same throughout. */}
          <ProductCard
            ean={product.ean}
            name={product.name && getCatalogNameLabel(product.name)}
            brand={product.brand && getCatalogNameLabel(product.brand)}
            category={null}
            trailing={<ProductUnitPriceDetails product={product} />}
          />
        </li>
      ))}
    </ul>
  );
}
