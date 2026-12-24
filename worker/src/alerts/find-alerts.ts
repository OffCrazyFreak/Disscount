import type pg from "pg";

import { chainDays, type ChainDays } from "./chain-days.js";
import { lastDays } from "./days.js";
import { judgeOffer, USUAL_DAYS } from "./judge-offer.js";
import { nextState, startState } from "./next-state.js";
import { pinnedChains } from "./pinned-chains.js";
import { readHistory } from "./read-history.js";
import { readWatches, type IWatch } from "./read-watches.js";
import {
  closeStaleNotifications,
  writeNotifications,
} from "./write-notifications.js";
import {
  removeStaleStates,
  writeStates,
  type IOutcome,
} from "./write-states.js";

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

function chainsOf(watch: IWatch, prices: ChainDays): ChainDays {
  return new Map(
    pinnedChains([...prices.keys()], watch.pinned).map((chain) => [
      chain,
      prices.get(chain)!,
    ]),
  );
}

async function writeOutcomes(
  client: pg.PoolClient,
  outcomes: IOutcome[],
  priceDate: string,
) {
  await writeStates(client, outcomes);
  await writeNotifications(client, outcomes, priceDate);
}

async function removeStale(client: pg.PoolClient) {
  await removeStaleStates(client);
  await closeStaleNotifications(client);
}

async function forEachBatch(
  client: pg.PoolClient,
  watches: IWatch[],
  days: string[],
  judge: (watch: IWatch, chains: ChainDays) => IOutcome,
  write: (outcomes: IOutcome[]) => Promise<void>,
) {
  const byProduct = Map.groupBy(watches, (watch) => watch.productKey);
  const products = [...byProduct.keys()];

  for (let from = 0; from < products.length; from += PRODUCTS_AT_A_TIME) {
    const keys = products.slice(from, from + PRODUCTS_AT_A_TIME);
    const history = await readHistory(client, keys, days[0]!, days.at(-1)!);

    await write(
      keys.flatMap((key) => {
        const prices = chainDays(history.get(key) ?? [], days);

        return byProduct
          .get(key)!
          .map((watch) => judge(watch, chainsOf(watch, prices)));
      }),
    );
  }
}

/** Between versions: a new or changed watch starts from the prices shown now, before the next version replaces them. */
async function startWatches(client: pg.PoolClient, days: string[]) {
  const today = days.length - 1;

  await forEachBatch(
    client,
    await readWatches(client, { onlyChanged: true }),
    days,
    (watch, chains) => {
      const judged = judgeOffer(chains, watch.rules, today);

      return {
        watch,
        judged,
        state: startState(judged, days[today]!),
        isAlert: false,
      };
    },
    (outcomes) => writeOutcomes(client, outcomes, days[today]!),
  );
}

// A watch made while the version was importing has no state yet, and that version already replaced the day's prices.
function startDay(days: string[], version: IVersion, last?: IVersion) {
  // On the first run ever offers already running are only noted, so nobody gets a burst of old news.
  if (!last) return days.length - 1;

  const day = days.indexOf(last.date);

  return Math.max(USUAL_DAYS, last.date === version.date ? day - 1 : day);
}

async function findIn(client: pg.PoolClient): Promise<IAlertRun | null> {
  const version = await newestVersion(client);
  const last = await lastRun(client);

  if (!version) return null;

  const days = lastDays(version.date, WINDOW_DAYS);

  if (last?.date === version.date && last.updated === version.updated) {
    await startWatches(client, days);
    await removeStale(client);

    return null;
  }

  const start = startDay(days, version, last);
  const watches = await readWatches(client, { onlyChanged: false });
  let alerts = 0;

  await forEachBatch(
    client,
    watches,
    days,
    (watch, chains) => {
      const previous =
        watch.state ??
        startState(judgeOffer(chains, watch.rules, start), days[start]!);
      const judged = judgeOffer(chains, watch.rules, days.length - 1);

      return { watch, judged, ...nextState(previous, judged, version.date) };
    },
    async (outcomes) => {
      await writeOutcomes(client, outcomes, version.date);
      alerts += outcomes.filter(({ isAlert }) => isAlert).length;
    },
  );

  await removeStale(client);
  await client.query(
    "INSERT INTO app.alert_run (data_date, version_updated, watches, alerts) VALUES ($1, $2, $3, $4)",
    [version.date, version.updated, watches.length, alerts],
  );

  return { date: version.date, watches: watches.length, alerts };
}

// Serialization failure and deadlock: Postgres undid the whole run, and a new one can succeed.
const RETRIABLE = ["40001", "40P01"];

function isRetriable(error: unknown) {
  return RETRIABLE.includes((error as { code?: string }).code ?? "");
}

async function findInOneSnapshot(pool: pg.Pool): Promise<IAlertRun | null> {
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

const ATTEMPTS = 3;

/** Works through the newest price version once, in one snapshot; null when there is nothing new. */
export async function findAlerts(pool: pg.Pool): Promise<IAlertRun | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await findInOneSnapshot(pool);
    } catch (error) {
      // A person marked a row seen, or deleted their account, after the snapshot was taken.
      if (!isRetriable(error) || attempt === ATTEMPTS) throw error;
    }
  }
}
