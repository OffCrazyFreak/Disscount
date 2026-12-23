import type pg from "pg";

import { chainDays } from "./chain-days.js";
import { lastDays } from "./days.js";
import { judgeOffer, USUAL_DAYS } from "./judge-offer.js";
import { nextState, startState } from "./next-state.js";
import { pinnedChains } from "./pinned-chains.js";
import { readHistory } from "./read-history.js";
import { readWatches, type IWatch } from "./read-watches.js";
import {
  removeStale,
  writeAlerts,
  writeStates,
  type IOutcome,
} from "./write-alerts.js";

interface IVersion {
  date: string;
  updated: string;
}

export interface IAlertRun {
  date: string;
  watches: number;
  alerts: number;
}

// Two usual-price windows, so a watch can also be judged as it stood after the last run, up to a month back.
const WINDOW_DAYS = 2 * USUAL_DAYS + 1;

const PRODUCTS_AT_A_TIME = 1_000;

async function newestVersion(client: pg.PoolClient) {
  const { rows } = await client.query<IVersion>(
    `SELECT data_date::text AS date, updated::text AS updated FROM prices.archive_version
     ORDER BY data_date DESC, updated DESC LIMIT 1`,
  );

  return rows[0];
}

async function lastRun(client: pg.PoolClient) {
  const { rows } = await client.query<IVersion>(
    `SELECT data_date::text AS date, version_updated::text AS updated FROM app.alert_run
     ORDER BY data_date DESC, version_updated DESC LIMIT 1`,
  );

  return rows[0];
}

/** A watch without a state starts from the prices of the last run, which were the ones shown when it was made. */
function judgeWatch(
  watch: IWatch,
  prices: ReturnType<typeof chainDays>,
  days: string[],
  startDay: number,
): IOutcome {
  const chains = new Map(
    pinnedChains([...prices.keys()], watch.pinned).map((chain) => [
      chain,
      prices.get(chain)!,
    ]),
  );
  const today = days.length - 1;
  const previous =
    watch.state ??
    startState(judgeOffer(chains, watch.rules, startDay), days[startDay]!);
  const judged = judgeOffer(chains, watch.rules, today);

  return { watch, judged, ...nextState(previous, judged, days[today]!) };
}

async function findIn(client: pg.PoolClient): Promise<IAlertRun | null> {
  const version = await newestVersion(client);
  const last = await lastRun(client);

  if (!version) return null;
  if (last?.date === version.date && last.updated === version.updated) {
    return null;
  }

  const days = lastDays(version.date, WINDOW_DAYS);
  // On the first run ever this is today, so offers already running send nobody a burst of old news.
  const startDay = Math.max(
    USUAL_DAYS,
    days.indexOf(last?.date ?? version.date),
  );

  const watches = await readWatches(client);
  const byProduct = Map.groupBy(watches, (watch) => watch.productKey);
  const products = [...byProduct.keys()];
  let alerts = 0;

  for (let from = 0; from < products.length; from += PRODUCTS_AT_A_TIME) {
    const keys = products.slice(from, from + PRODUCTS_AT_A_TIME);
    const history = await readHistory(client, keys, days[0]!, version.date);
    const outcomes = keys.flatMap((key) => {
      const prices = chainDays(history.get(key) ?? [], days);

      return byProduct
        .get(key)!
        .map((watch) => judgeWatch(watch, prices, days, startDay));
    });

    await writeStates(client, outcomes);
    alerts += await writeAlerts(client, outcomes, version.date);
  }

  await removeStale(client);
  await client.query(
    "INSERT INTO app.alert_run (data_date, version_updated, watches, alerts) VALUES ($1, $2, $3, $4)",
    [version.date, version.updated, watches.length, alerts],
  );

  return { date: version.date, watches: watches.length, alerts };
}

/** Works through the newest price version once, in one snapshot; null when there is nothing new. */
export async function findAlerts(pool: pg.Pool): Promise<IAlertRun | null> {
  const client = await pool.connect();
  let failure: unknown;

  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const run = await findIn(client);
    await client.query("COMMIT");

    return run;
  } catch (error) {
    failure = error;
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release(failure !== undefined);
  }
}
