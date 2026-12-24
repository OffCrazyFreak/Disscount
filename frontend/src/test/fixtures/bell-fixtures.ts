import type { PriceDropDto, ShopPriceDto } from "@/lib/api/types";

export function shopPrice(
  chain: string,
  avgCents: number,
  lowestCents = avgCents,
): ShopPriceDto {
  return { chain, avgCents, lowestCents, isSale: false };
}

/** Usually 3.00, new, and watched under its own name as the barcode. */
export function priceDrop(
  name: string,
  shops: ShopPriceDto[],
  overrides: Partial<PriceDropDto> = {},
): PriceDropDto {
  return {
    id: `offer-${name}`,
    productApiIds: [name],
    name,
    sizeAmount: 0.25,
    sizeUnit: "kg",
    usualCents: 300,
    shops,
    isNew: true,
    ...overrides,
  };
}
