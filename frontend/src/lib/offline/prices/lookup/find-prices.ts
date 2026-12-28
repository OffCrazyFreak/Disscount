import {
  ByteReader,
  unfoldSign,
} from "@/lib/offline/prices/lookup/byte-reader";

import { isTooOld } from "@/lib/offline/prices/lookup/is-too-old";

export interface INearbyPrice {
  productId: number;
  chain: string;
  store: string;
  /** The day the chain's prices are from */
  date: string;
  priceCents: number;
  specialCents: number | null;
}

interface IChainHeader {
  code: string;
  date: string;
  stores: string[];
}

function countBits(bytes: Uint8Array): number {
  let count = 0;

  for (const byte of bytes) {
    for (let rest = byte; rest; rest &= rest - 1) count += 1;
  }

  return count;
}

function hasBit(row: Uint8Array, position: number): boolean {
  return (row[position >> 3] & (128 >> (position & 7))) !== 0;
}

// Zero for none, else one more than the folded step from the price.
function specialOf(code: number, price: number): number | null {
  return code === 0 ? null : price + unfoldSign(code - 1);
}

function readChain(
  file: ByteReader,
  { code, date, stores }: IChainHeader,
  wanted: Set<number>,
  visit: (price: INearbyPrice) => void,
) {
  const products = file.whole();
  const rowBytes = (stores.length + 7) >> 3;
  const ids = file.steps(products);
  const usualPrices = file.wholes(products);
  const usualSpecials = file.wholes(products);
  const sold = file.raw(products * rowBytes);
  const differs = file.raw(products * rowBytes);
  // Read the exceptions up front so a broad search can consume one offer at a time.
  const steps = file.fork();
  file.skip(countBits(differs));
  const others = file.whole();
  if (isTooOld({ day: date })) {
    file.skip(2 * others);
    return;
  }
  const positions = file.steps(others);
  const specials = file.wholes(others);

  let next = 0;
  let position = 0;

  for (let n = 0; n < products; n++) {
    const soldHere = sold.subarray(n * rowBytes, (n + 1) * rowBytes);
    const differsHere = differs.subarray(n * rowBytes, (n + 1) * rowBytes);

    if (!wanted.has(ids[n])) {
      steps.skip(countBits(differsHere));
      position += countBits(soldHere);
      continue;
    }

    stores.forEach((store, slot) => {
      if (!hasBit(soldHere, slot)) return;

      const step = hasBit(differsHere, slot) ? steps.signed() : 0;
      const priceCents = usualPrices[n] + step;

      while (positions[next] < position) next++;
      const special =
        positions[next] === position ? specials[next++] : usualSpecials[n];
      visit({
        productId: ids[n],
        chain: code,
        store,
        date,
        priceCents,
        specialCents: specialOf(special, priceCents),
      });
      position += 1;
    });
  }
}

export function visitPrices(
  content: Uint8Array,
  wanted: Set<number>,
  visit: (price: INearbyPrice) => void,
) {
  const file = new ByteReader(content);
  const header = JSON.parse(
    new TextDecoder().decode(file.raw(file.whole())),
  ) as { chains: IChainHeader[] };

  for (const chain of header.chains) readChain(file, chain, wanted, visit);
}

export function findPrices(content: Uint8Array, wanted: Set<number>) {
  const prices: INearbyPrice[] = [];
  visitPrices(content, wanted, (price) => prices.push(price));
  return prices;
}
