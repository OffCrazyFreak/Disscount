import type { PriceDropDto } from "@/lib/api/types";

/** The shop the person is going to when the product is on offer there, else the cheapest one on offer. */
export function pickShop(
  offer: PriceDropDto,
  tappedShop: string | null,
): string {
  const tapped = offer.shops.find(({ chain }) => chain === tappedShop);

  return (tapped ?? offer.shops[0]).chain;
}
