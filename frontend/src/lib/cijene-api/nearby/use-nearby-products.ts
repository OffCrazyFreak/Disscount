import { useMemo } from "react";

import { toNearbyProduct } from "@/lib/cijene-api/nearby/nearby-shapes";
import type { IOnlineRead } from "@/lib/cijene-api/nearby/use-is-stuck";
import { nearbyOf, useNearby } from "@/lib/cijene-api/nearby/use-nearby";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import { httpStatus } from "@/lib/offline/writes/failure-policy";
import { getNewestPriceDate } from "@/utils/price/product-price-utils";

export interface IProductRead extends IOnlineRead {
  data: ProductResponse | undefined;
  dataUpdatedAt: number;
}

interface INearbyProducts {
  /** Only those that stand in for a missing or older online answer */
  products: ReadonlyMap<string, ProductResponse>;
  /** The newest day among them, null without any */
  day: string | null;
  /** The phone is still looking, so nothing is known to be missing yet */
  isLooking: boolean;
}

// One object for every render without any, so lists are not worked out again.
const NONE: INearbyProducts = {
  products: new Map(),
  day: null,
  isLooking: false,
};
const LOOKING: INearbyProducts = { ...NONE, isLooking: true };

function dayOf(product: ProductResponse | undefined): string | null {
  return product ? getNewestPriceDate(product) : null;
}

/** Products from the files on this phone, for the barcodes whose online answer is missing or older. */
export function useNearbyProducts(
  eans: string[],
  reads: IProductRead[],
): INearbyProducts {
  const { found, isLooking } = useNearby(
    eans,
    reads.map((read) => ({ ...read, day: dayOf(read.data) })),
  );

  return useMemo(() => {
    if (!found) return isLooking ? LOOKING : NONE;

    const products = new Map<string, ProductResponse>();
    let newest: string | null = null;

    eans.forEach((ean, index) => {
      const nearby = nearbyOf(found, ean);
      if (!nearby) return;

      // The server knows no such product, whatever another read is stuck on.
      if (httpStatus(reads[index]?.error) === 404) return;

      const online = reads[index]?.data;
      const product = toNearbyProduct(ean, nearby, online);
      const day = dayOf(product);
      const onlineDay = dayOf(online);

      // Online prices cover every store, so those of the same day stay.
      if (day === null || (onlineDay !== null && onlineDay >= day)) return;

      products.set(ean, product);
      if (newest === null || day > newest) newest = day;
    });

    return products.size > 0 ? { products, day: newest, isLooking } : NONE;
  }, [eans, reads, found, isLooking]);
}
