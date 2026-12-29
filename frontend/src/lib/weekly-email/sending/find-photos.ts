import "server-only";

import { getVerifiedProductImages } from "@/lib/api/product-images/server";

export interface IEmailPhoto {
  url: string;
  /** Open Food Facts photos may be shown only with a credit. */
  needsCredit: boolean;
}

/** Only photos somebody confirmed; a product without one, or a slow backend, leaves a grey square. */
export async function findPhotos(
  productKeys: Set<string>,
): Promise<Map<string, IEmailPhoto>> {
  const found = await Promise.all(
    [...productKeys].map(async (productKey) => {
      const images = await getVerifiedProductImages(productKey);

      return [productKey, images?.data.images[0]] as const;
    }),
  );

  return new Map(
    found.flatMap(([productKey, image]) =>
      image
        ? [
            [
              productKey,
              {
                url: image.smallUrl,
                needsCredit: image.source === "OPEN_FOOD_FACTS",
              },
            ],
          ]
        : [],
    ),
  );
}
