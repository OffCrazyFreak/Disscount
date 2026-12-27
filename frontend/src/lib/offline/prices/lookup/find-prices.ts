import {
  ByteReader,
  unfoldSign,
} from "@/lib/offline/prices/lookup/byte-reader";

export interface INearbyPrice {
  productId: number;
  chain: string;
  store: string;
  /** The day the chain's prices are from */
  date: string;
  priceCents: number;
  specialCents: number | null;
}

/** Which of a chain's stores in one square sell each of its products, as rows of bits. */
export interface IChainRows {
  chain: string;
  stores: string[];
  ids: Int32Array;
  sold: Uint8Array;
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

export function hasBit(row: Uint8Array, position: number): boolean {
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
  onRows?: (rows: IChainRows) => void,
): INearbyPrice[] {
  const products = file.whole();
  const rowBytes = (stores.length + 7) >> 3;
  const ids = file.steps(products);
  const usualPrices = file.wholes(products);
  const usualSpecials = file.wholes(products);
  const sold = file.raw(products * rowBytes);
  onRows?.({ chain: code, stores, ids, sold });
  const differs = file.raw(products * rowBytes);
  const found = new Map<number, INearbyPrice>();
  let position = 0;

  for (let n = 0; n < products; n++) {
    const soldHere = sold.subarray(n * rowBytes, (n + 1) * rowBytes);
    const differsHere = differs.subarray(n * rowBytes, (n + 1) * rowBytes);

    if (!wanted.has(ids[n])) {
      file.skip(countBits(differsHere));
      position += countBits(soldHere);
      continue;
    }

    stores.forEach((store, slot) => {
      if (!hasBit(soldHere, slot)) return;

      const step = hasBit(differsHere, slot) ? file.signed() : 0;
      const priceCents = usualPrices[n] + step;

      found.set(position, {
        productId: ids[n],
        chain: code,
        store,
        date,
        priceCents,
        specialCents: specialOf(usualSpecials[n], priceCents),
      });
      position += 1;
    });
  }

  const others = file.whole();
  const positions = file.steps(others);

  for (const at of positions) {
    const special = file.whole();
    const price = found.get(at);

    if (price) price.specialCents = specialOf(special, price.priceCents);
  }

  return [...found.values()];
}

/** The wanted products' prices in every store of one square's file (worker/src/offline/format/encode-prices.ts). */
export function findPrices(
  content: Uint8Array,
  wanted: Set<number>,
  onRows?: (rows: IChainRows) => void,
): INearbyPrice[] {
  const file = new ByteReader(content);
  const header = JSON.parse(
    new TextDecoder().decode(file.raw(file.whole())),
  ) as { chains: IChainHeader[] };

  return header.chains.flatMap((chain) =>
    readChain(file, chain, wanted, onRows),
  );
}
