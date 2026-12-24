import { ByteWriter, foldSign } from "./byte-writer.js";

export interface IProductPrices {
  id: number;
  /** Positions in the chain's store list, ascending and without repeats, with the price each store asks */
  stores: number[];
  prices: number[];
  /** Zero for none */
  specials: number[];
}

export interface IChainHeader {
  code: string;
  /** The day the chain's prices are from */
  date: string;
  stores: string[];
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
 * that asks another price, then only those other prices. Whole-byte rows keep a day's change small. Each product goes
 * straight into its bytes, since a city's millions of prices do not fit in the worker's memory as objects.
 */
export class ChainBlock {
  readonly ids: number[] = [];

  private readonly idSteps = new ByteWriter();
  private readonly usualPrices = new ByteWriter();
  private readonly usualSpecials = new ByteWriter();
  private readonly sold = new ByteWriter();
  private readonly differs = new ByteWriter();
  private readonly otherPrices = new ByteWriter();
  private readonly otherSpecialSteps = new ByteWriter();
  private readonly otherSpecials = new ByteWriter();
  private otherSpecialCount = 0;
  private lastOtherSpecial = 0;
  private position = 0;

  constructor(readonly header: IChainHeader) {}

  /** Products come in the order of their ids. */
  add({ id, stores, prices, specials }: IProductPrices) {
    const rowBytes = (this.header.stores.length + 7) >> 3;
    const soldHere = new Uint8Array(rowBytes);
    const differsHere = new Uint8Array(rowBytes);
    const codes = specials.map((special, n) =>
      specialCode(prices[n]!, special),
    );
    const usualPrice = mostCommon(prices);
    const usualSpecial = mostCommon(codes);

    stores.forEach((slot, n) => {
      setBit(soldHere, slot);

      if (prices[n] !== usualPrice) {
        setBit(differsHere, slot);
        this.otherPrices.signed(prices[n]! - usualPrice);
      }

      if (codes[n] !== usualSpecial) {
        this.otherSpecialSteps.whole(this.position - this.lastOtherSpecial);
        this.otherSpecials.whole(codes[n]!);
        this.lastOtherSpecial = this.position;
        this.otherSpecialCount += 1;
      }

      this.position += 1;
    });

    this.idSteps.whole(id - (this.ids.at(-1) ?? 0));
    this.ids.push(id);
    this.usualPrices.whole(usualPrice);
    this.usualSpecials.whole(usualSpecial);
    this.sold.raw(soldHere);
    this.differs.raw(differsHere);
  }

  writeTo(out: ByteWriter) {
    out.whole(this.ids.length);
    out.raw(this.idSteps.done());
    out.raw(this.usualPrices.done());
    out.raw(this.usualSpecials.done());
    out.raw(this.sold.done());
    out.raw(this.differs.done());
    out.raw(this.otherPrices.done());
    out.whole(this.otherSpecialCount);
    out.raw(this.otherSpecialSteps.done());
    out.raw(this.otherSpecials.done());
  }
}

/** A square's price file: a JSON header with each chain's stores, then the chains' blocks in the same order. */
export function encodePrices(chains: ChainBlock[]): Uint8Array {
  const out = new ByteWriter();
  const header = new TextEncoder().encode(
    JSON.stringify({
      form: PRICES_FORM,
      chains: chains.map((chain) => chain.header),
    }),
  );

  out.whole(header.length);
  out.raw(header);
  chains.forEach((chain) => chain.writeTo(out));

  return out.done();
}
