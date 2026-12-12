import type { IBreadcrumbStep } from "@/utils/seo/breadcrumb-json-ld";
import { aislePath, typePath } from "@/utils/links/category-links";
import { productPath } from "@/utils/links/product-links";

interface ICategoryStep {
  slug: string;
  name: string;
}

interface IProductBreadcrumbInput {
  ean: string;
  productName: string;
  homeLabel: string;
  productsLabel: string;
  /** Null when no category lists the product or the backend failed, which drops both steps. */
  category: { aisle: ICategoryStep; type: ICategoryStep } | null;
}

export function productBreadcrumbSteps({
  ean,
  productName,
  homeLabel,
  productsLabel,
  category,
}: IProductBreadcrumbInput): IBreadcrumbStep[] {
  return [
    { label: homeLabel, path: "/" },
    { label: productsLabel, path: "/products" },
    ...(category
      ? [
          { label: category.aisle.name, path: aislePath(category.aisle.slug) },
          {
            label: category.type.name,
            path: typePath(category.aisle.slug, category.type.slug),
          },
        ]
      : []),
    { label: productName, path: productPath(ean) },
  ];
}
