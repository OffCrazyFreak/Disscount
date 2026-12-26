import { describe, expect, it } from "vitest";

import { chainDays, type IHistoryRow } from "./chain-days.js";
import { lastDays } from "./days.js";
import { judgeOffer, type IRule } from "./judge-offer.js";
import { nextState, startState, type IOfferState } from "./next-state.js";

const LAST_DAY = "2026-12-20";
const DAYS = lastDays(LAST_DAY, 61);
const TEN_PERCENT: IRule[] = [{ type: "PERCENTAGE", threshold: 10 }];

function row(
  date: string,
  avgCents: number | null,
  chain = "konzum",
  codeId = 1,
  stores = 1,
): IHistoryRow {
  return {
    chain,
    codeId,
    date,
    avgCents,
    minCents: avgCents,
    stores: avgCents === null ? 0 : stores,
  };
}

function judge(
  rows: IHistoryRow[],
  rules = TEN_PERCENT,
  day = DAYS.length - 1,
) {
  return judgeOffer(chainDays(rows, DAYS), rules, day);
}

function offerChains(...args: Parameters<typeof judge>): string[] {
  return judge(...args).offers.map(({ chain }) => chain);
}

/** The days an alert fires on, walking the last 30 days with the state carried over like nightly runs. */
function alertDays(rows: IHistoryRow[], rules = TEN_PERCENT): string[] {
  const chains = chainDays(rows, DAYS);
  const alerts: string[] = [];
  let state: IOfferState = startState(judgeOffer(chains, rules, 30), DAYS[30]!);

  for (let day = 31; day < DAYS.length; day++) {
    const next = nextState(state, judgeOffer(chains, rules, day), DAYS[day]!);

    state = next.state;
    if (next.isAlert) alerts.push(DAYS[day]!);
  }

  return alerts;
}

describe("chainDays", () => {
  it("carries a price forward until it changes, and drops a chain that stopped selling", () => {
    const [first, second, third] = DAYS;
    const days = chainDays([row(first!, 100), row(third!, null)], DAYS).get(
      "konzum",
    )!;

    expect(days.slice(0, 3)).toEqual([
      { avgCents: 100, lowestCents: 100 },
      { avgCents: 100, lowestCents: 100 },
      null,
    ]);
    expect(second).toBe("2026-10-22");
  });

  it("weighs a chain's codes by their stores and takes the cheapest store of all", () => {
    const rows = [
      row(DAYS[0]!, 100, "spar", 1, 3),
      row(DAYS[0]!, 200, "spar", 2, 1),
    ];

    expect(chainDays(rows, DAYS).get("spar")![0]).toEqual({
      avgCents: 125,
      lowestCents: 100,
    });
  });
});

describe("judgeOffer", () => {
  it("compares the cheapest chain with the middle of its own last 30 days", () => {
    const rows = [
      row("2026-01-01", 300),
      row("2026-01-01", 280, "spar", 2),
      row(LAST_DAY, 240),
    ];

    expect(judge(rows)).toEqual({
      best: { chain: "konzum", avgCents: 240, lowestCents: 240 },
      usualCents: 280,
      offers: [{ chain: "konzum", avgCents: 240, lowestCents: 240 }],
    });
  });

  it("accepts exactly the threshold, in percent and in euros, and any one of two rules", () => {
    const rows = [row("2026-01-01", 290), row(LAST_DAY, 261)];

    expect(offerChains(rows)).toEqual(["konzum"]);
    expect(offerChains(rows, [{ type: "ABSOLUTE", threshold: 0.29 }])).toEqual([
      "konzum",
    ]);
    expect(offerChains(rows, [{ type: "ABSOLUTE", threshold: 0.3 }])).toEqual(
      [],
    );
    expect(
      offerChains(rows, [{ type: "ABSOLUTE", threshold: 0.3 }, ...TEN_PERCENT]),
    ).toEqual(["konzum"]);
  });

  it("lists every chain on offer, cheapest first", () => {
    const rows = [
      row("2026-01-01", 300),
      row("2026-01-01", 300, "spar", 2),
      row("2026-01-01", 300, "tommy", 3),
      row(LAST_DAY, 250),
      row(LAST_DAY, 240, "tommy", 3),
    ];

    expect(offerChains(rows)).toEqual(["tommy", "konzum"]);
  });

  it("knows no usual price under 14 days of prices", () => {
    const rows = (start: string) => [row(start, 300), row(LAST_DAY, 200)];

    expect(judge(rows("2026-12-07")).usualCents).toBeNull();
    expect(judge(rows("2026-12-06"))).toMatchObject({
      usualCents: 300,
      offers: [{ chain: "konzum" }],
    });
  });
});

describe("one alert per offer", () => {
  it("fires once when a price drops, and not while the offer lasts", () => {
    expect(alertDays([row("2026-01-01", 300), row("2026-12-10", 240)])).toEqual(
      ["2026-12-10"],
    );
  });

  it("stays silent about an offer that ran before the watch", () => {
    expect(alertDays([row("2026-01-01", 300), row("2026-11-18", 240)])).toEqual(
      [],
    );
  });

  it("fires again inside an offer only at 5% lower", () => {
    const drop = [row("2026-01-01", 300), row("2026-12-10", 240)];

    expect(alertDays([...drop, row("2026-12-12", 229)])).toEqual([
      "2026-12-10",
    ]);
    expect(alertDays([...drop, row("2026-12-12", 228)])).toEqual([
      "2026-12-10",
      "2026-12-12",
    ]);
  });

  it("waits 7 days before the next offer at the same price", () => {
    const first = [
      row("2026-01-01", 300),
      row("2026-12-01", 240),
      row("2026-12-03", 300),
    ];

    expect(alertDays([...first, row("2026-12-07", 240)])).toEqual([
      "2026-12-01",
    ]);
    expect(alertDays([...first, row("2026-12-08", 240)])).toEqual([
      "2026-12-01",
      "2026-12-08",
    ]);
  });

  it("fires on a slow slide on the day it passes the threshold", () => {
    const slide = Array.from({ length: 8 }, (_, step) =>
      row(`2026-12-1${step}`, 300 - step * 6),
    );

    expect(alertDays([row("2026-01-01", 300), ...slide])).toEqual([
      "2026-12-15",
    ]);
  });

  it("does not repeat an offer after a day out of stock", () => {
    const offer = [row("2026-01-01", 300), row("2026-12-01", 240)];

    expect(
      alertDays([...offer, row("2026-12-10", null), row("2026-12-11", 240)]),
    ).toEqual(["2026-12-01"]);
  });

  it("lets a long offer become the usual price without a new alert", () => {
    expect(alertDays([row("2026-01-01", 300), row("2026-11-22", 240)])).toEqual(
      ["2026-11-22"],
    );
    expect(
      offerChains([row("2026-01-01", 300), row("2026-11-22", 240)]),
    ).toEqual([]);
  });
});
