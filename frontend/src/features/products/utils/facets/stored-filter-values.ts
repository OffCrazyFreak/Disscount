import type { IFacetSelect } from "@/features/products/hooks/filters/use-product-facets";
import { resolveCategoryPick } from "@/features/products/utils/facets/category-pick";
import { selectsEveryOption } from "@/features/products/utils/facets/selects-every-option";

/** What a pick writes to the URL: nothing once every option is chosen, since that filters nothing out. */
export function storedFilterValues(
  facet: IFacetSelect,
  values: string[],
  allMeansNone = false,
): string[] {
  if (!facet.aisles) {
    return allMeansNone && selectsEveryOption(facet, values) ? [] : values;
  }

  const picks = resolveCategoryPick(facet.selected, values);
  // Aisles alone decide, because "select all" takes only the types of the aisles that are open.
  const aisles = facet.aisles.map((aisle) => aisle.value);

  return allMeansNone &&
    selectsEveryOption({ ...facet, options: aisles }, picks)
    ? []
    : picks;
}
