import { ByteWriter, foldSign } from "./byte-writer.js";

export interface IProductPrices {
  id: number;
  /** Positions in the chain's store list, ascending and without repeats, with the price each store asks */
  stores: number[];
  prices: number[];
  /** Zero for none */
  specials: number[];
}

export interface IChainBlock {
  code: string;
  /** The day the chain's prices are from */
  date: string;
  stores: string[];
  /** Ascending by id */
  products: IProductPrices[];
}

export const PRICES_FORM = 1;

function mostCommon(values: number[]): number {
  const counts = new Map<number, number>();
  let best = values[0]!;

  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);

    if (counts.get(value)! > counts.get(best)!) best = value;
  }

  return best;
}

// As a step from the price, since most specials sit a little below it.
function specialCode(price: number, special: number): number {
  return special === 0 ? 0 : 1 + foldSign(special - price);
}

function setBit(row: Uint8Array, position: number) {
  row[position >> 3]! |= 128 >> (position & 7);
}

/**
 * One chain in one square: per product its usual price and special, a bit per store that sells it and a bit per store
 * that asks another price, then only those other prices. Whole-byte rows keep a day's change small.
 */
function writeChain(out: ByteWriter, { stores, products }: IChainBlock) {
  const rowBytes = (stores.length + 7) >> 3;
  const sold = new Uint8Array(products.length * rowBytes);
  const differs = new Uint8Array(products.length * rowBytes);
  const otherPrices = new ByteWriter();
  const otherSpecials: { position: number; code: number }[] = [];
  const usual = products.map((product) => ({
    price: mostCommon(product.prices),
    special: mostCommon(
      product.specials.map((special, n) =>
        specialCode(product.prices[n]!, special),
      ),
    ),
  }));
  let position = 0;

  products.forEach((product, n) => {
    const row = n * rowBytes;

    product.stores.forEach((store, at) => {
      const price = product.prices[at]!;
      const code = specialCode(price, product.specials[at]!);

      setBit(sold.subarray(row, row + rowBytes), store);

      if (price !== usual[n]!.price) {
        setBit(differs.subarray(row, row + rowBytes), store);
        otherPrices.signed(price - usual[n]!.price);
      }

      if (code !== usual[n]!.special) otherSpecials.push({ position, code });

      position += 1;
    });
  });

  out.whole(products.length);
  products.forEach(({ id }, n) => out.whole(id - (products[n - 1]?.id ?? 0)));
  usual.forEach(({ price }) => out.whole(price));
  usual.forEach(({ special }) => out.whole(special));
  out.raw(sold);
  out.raw(differs);
  out.raw(otherPrices.done());
  out.whole(otherSpecials.length);
  otherSpecials.forEach((other, n) =>
    out.whole(other.position - (otherSpecials[n - 1]?.position ?? 0)),
  );
  otherSpecials.forEach(({ code }) => out.whole(code));
}

/** A square's price file: a JSON header with each chain's stores, then the chains' blocks in the same order. */
export function encodePrices(chains: IChainBlock[]): Uint8Array {
  const out = new ByteWriter();
  const header = new TextEncoder().encode(
    JSON.stringify({
      form: PRICES_FORM,
      chains: chains.map(({ code, date, stores }) => ({ code, date, stores })),
    }),
  );

  out.whole(header.length);
  out.raw(header);
  chains.forEach((chain) => writeChain(out, chain));

  return out.done();
}
