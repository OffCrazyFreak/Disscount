export const SIMILAR_PRODUCT_LIMIT = 8;

export interface ISimilarProduct {
  ean: string;
  name: string;
  brand: string | null;
}

type MaybeNamedProduct = Omit<ISimilarProduct, "name"> & {
  name: string | null;
};

/** A nameless product would leave a link with no descriptive text, so it is skipped. */
export function similarProducts(
  categoryProducts: MaybeNamedProduct[],
  currentEan: string,
): ISimilarProduct[] {
  return categoryProducts
    .filter(
      (item): item is ISimilarProduct =>
        item.ean !== currentEan && Boolean(item.name),
    )
    .slice(0, SIMILAR_PRODUCT_LIMIT);
}
