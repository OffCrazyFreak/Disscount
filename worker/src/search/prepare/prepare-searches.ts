import { setTimeout as wait } from "node:timers/promises";

import { z } from "zod";

import { log } from "../../log.js";
import { dueSearches } from "./due-searches.js";
import { LIKELY_SEARCHES } from "./likely-searches.js";
import { readPrepared, savePrepared } from "./prepared-state.js";
import type { ISearchAddresses } from "./search-addresses.js";

interface IPrepareDependencies {
  workDir: string;
  now?: () => Date;
  /** Between two requests: the price API answers one address 300 times a minute (docs/INFRASTRUCTURE.md). */
  gapMs?: number;
}

const GAP_MS = 250;
const TIMEOUT_MS = 20_000;
const MAX_FAILURES_IN_A_ROW = 5;

// The next import waits for this run to end, and the whole list takes about 6 minutes.
const MAX_RUN_MS = 10 * 60 * 1000;

/** The web app's PRICE_FORM and the backend's KeptAnswers.FORM, held together by contracts/openapi-v1.json. */
export const PRICE_FORM = "2";

const versionSchema = z.object({ rebuiltAt: z.string(), current: z.boolean() });

function ask(url: string, site: string) {
  return fetch(url, {
    headers: { Origin: site },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

// The address the web app asks for a search's first results page (getProductByName in the frontend).
function searchUrl(priceApi: string, q: string, rebuiltAt: string) {
  const query = new URLSearchParams({
    q,
    size: "100",
    sort: "best",
    page: "0",
    v: rebuiltAt,
    f: PRICE_FORM,
  });

  return `${priceApi}/v1/search?${query}`;
}

async function prepareOne(
  { priceApi, site }: ISearchAddresses,
  q: string,
  rebuiltAt: string,
): Promise<"ready" | "outdated" | "failed"> {
  try {
    const response = await ask(searchUrl(priceApi, q, rebuiltAt), site);
    // Read to the end, or Cloudflare may drop the answer instead of keeping it.
    await response.arrayBuffer();

    if (!response.ok) return "failed";

    // The backend marks an answer private once newer prices are in, as nothing keeps it then.
    return response.headers.get("cache-control")?.includes("private")
      ? "outdated"
      : "ready";
  } catch {
    return "failed";
  }
}

async function readRebuild({ priceApi, site }: ISearchAddresses) {
  const response = await ask(`${priceApi}/v1/search/version`, site);

  return versionSchema.parse(await response.json());
}

async function prepareFrom(
  due: ReturnType<typeof dueSearches>,
  askWord: (word: string) => ReturnType<typeof prepareOne>,
  gapMs: number,
) {
  const giveUpAt = Date.now() + MAX_RUN_MS;
  const failed = new Set(due.failed);
  let ready = due.ready;
  let failedInARow = 0;

  const remaining = LIKELY_SEARCHES.slice(ready, due.until).map(
    (_, index) => ready + index,
  );

  for (const index of [...due.failed, ...remaining]) {
    if (index >= due.until) break;
    if (failedInARow >= MAX_FAILURES_IN_A_ROW || Date.now() >= giveUpAt) break;

    const gap = wait(gapMs);
    const outcome = await askWord(LIKELY_SEARCHES[index]!);

    if (outcome === "outdated") break;

    ready = Math.max(ready, index + 1);
    if (outcome === "failed") {
      failed.add(index);
      failedInARow += 1;
    } else {
      failed.delete(index);
      failedInARow = 0;
    }
    await gap;
  }

  return { ready, failed: [...failed] };
}

/** Asks likely searches ahead of people, so Cloudflare already holds their answers (docs/SEARCH.md). */
export async function prepareSearches(
  addresses: ISearchAddresses,
  { workDir, now = () => new Date(), gapMs = GAP_MS }: IPrepareDependencies,
) {
  const { rebuiltAt, current } = await readRebuild(addresses);

  // Newer prices wait for their search rebuild, and nothing is kept until then.
  if (!current) return;

  const last = await readPrepared(workDir);
  const version = `${rebuiltAt}|${PRICE_FORM}`;
  const due = dueSearches(last, version, now());

  if (due.ready >= due.until && !due.failed.some((index) => index < due.until))
    return;

  const started = Date.now();
  const { ready, failed } = await prepareFrom(
    due,
    (word) => prepareOne(addresses, word, rebuiltAt),
    gapMs,
  );

  await savePrepared(workDir, {
    version,
    ready,
    failed,
    preparedOn: due.preparedOn,
    wholeListOn:
      ready >= due.until && !failed.length ? due.wholeListOn : last.wholeListOn,
  });
  log.info("likely searches prepared", {
    from: due.ready,
    failed: failed.length,
    ready,
    until: due.until,
    seconds: Math.round((Date.now() - started) / 1000),
  });
}
