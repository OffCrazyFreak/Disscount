// One prices.chain_price_history row: a chain code's price from that day on, no price when the chain stopped selling it.
export interface IHistoryRow {
  chain: string;
  codeId: number;
  date: string;
  avgCents: number | null;
  minCents: number | null;
  stores: number;
}

export interface IChainPrice {
  avgCents: number;
  lowestCents: number;
}

/** Each chain's price on each of the given days, null on a day it did not sell the product. */
export type ChainDays = Map<string, (IChainPrice | null)[]>;

type Priced = IHistoryRow & { avgCents: number };

function isPriced(row: IHistoryRow): row is Priced {
  return row.avgCents !== null && row.stores > 0;
}

// Several codes of one chain weigh by their stores, as the price history chart does (ChainHistory.java).
function combine(codes: Iterable<IHistoryRow>): IChainPrice | null {
  const selling = [...codes].filter(isPriced);

  if (selling.length === 0) return null;

  const stores = selling.reduce((sum, row) => sum + row.stores, 0);
  const weighted = selling.reduce(
    (sum, row) => sum + row.avgCents * row.stores,
    0,
  );

  return {
    avgCents: Math.round(weighted / stores),
    lowestCents: Math.min(
      ...selling.map((row) => row.minCents ?? row.avgCents),
    ),
  };
}

/** The history has a row only when a price changes, so the last one is carried forward; rows come sorted by date. */
export function chainDays(rows: IHistoryRow[], days: string[]): ChainDays {
  const result: ChainDays = new Map();

  for (const [chain, own] of Map.groupBy(rows, (row) => row.chain)) {
    const latest = new Map<number, IHistoryRow>();
    let next = 0;

    result.set(
      chain,
      days.map((day) => {
        for (; next < own.length && own[next]!.date <= day; next++) {
          latest.set(own[next]!.codeId, own[next]!);
        }

        return combine(latest.values());
      }),
    );
  }

  return result;
}
