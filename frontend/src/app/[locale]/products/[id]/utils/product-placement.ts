import "server-only";

import {
  OPTIONAL_LOOKUP_TIMEOUT_MS,
  getCategories,
  getProductTaxonomy,
} from "@/lib/api/catalog-categories/server";
import type { CategoryAisle, CategoryType } from "@/lib/api/types";

export interface IProductPlacement {
  /** The main key the category pages list the product under, which a linked barcode's page differs from. */
  key: string;
  aisle: CategoryAisle;
  type: CategoryType;
}

/** The aisle and type whose pages list the product; null when none does or a lookup fails, never failing the page. */
export async function productPlacement(
  key: string,
): Promise<IProductPlacement | null> {
  const taxonomy = await getProductTaxonomy(key);
  if (!taxonomy) return null;

  try {
    const aisle = (await getCategories(OPTIONAL_LOOKUP_TIMEOUT_MS)).find(
      (candidate) => candidate.id === taxonomy.aisleId,
    );
    const type = aisle?.types.find(
      (candidate) => candidate.id === taxonomy.typeId,
    );

    return aisle && type ? { key: taxonomy.key, aisle, type } : null;
  } catch (error) {
    console.warn("[catalog] category tree lookup failed", error);

    return null;
  }
}
