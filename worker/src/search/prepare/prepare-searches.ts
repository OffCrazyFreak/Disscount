import { setTimeout as wait } from "node:timers/promises";

import { z } from "zod";

import { log } from "../../log.js";
import { dueSearches } from "./due-searches.js";
import { LIKELY_SEARCHES } from "./likely-searches.js";
import { readPrepared, savePrepared } from "./prepared-state.js";

export interface ISearchAddresses {
  priceApi: string;
  /** Cloudflare keeps one copy per asking site, so the requests name ours. */
  site: string;
}

interface IPrepareDependencies {
  workDir: string;
  now?: () => Date;
  /** Between two requests: the price API answers one address 300 times a minute (docs/INFRASTRUCTURE.md). */
  gapMs?: number;
}

const GAP_MS = 250;
const TIMEOUT_MS = 20_000;
const MAX_FAILURES = 5;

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

/** Asks likely searches ahead of people, so Cloudflare already holds their answers (docs/SEARCH.md). */
export async function prepareSearches(
  addresses: ISearchAddresses,
  { workDir, now = () => new Date(), gapMs = GAP_MS }: IPrepareDependencies,
) {
  const { rebuiltAt, current } = await readRebuild(addresses);

  // Newer prices wait for their search rebuild, and nothing is kept until then.
  if (!current) return;

  const { prepared, until } = dueSearches(
    await readPrepared(workDir),
    rebuiltAt,
    now(),
  );

  if (prepared.ready >= until) return;

  const started = Date.now();
  const count = { ready: 0, failed: 0, outdated: 0 };

  while (prepared.ready < until && count.failed < MAX_FAILURES) {
    const gap = wait(gapMs);
    const word = LIKELY_SEARCHES[prepared.ready]!;
    const outcome = await prepareOne(addresses, word, rebuiltAt);

    count[outcome] += 1;
    if (outcome === "outdated") break;

    prepared.ready += 1;
    await gap;
  }

  await savePrepared(workDir, prepared);
  log.info("likely searches prepared", {
    ...count,
    seconds: Math.round((Date.now() - started) / 1000),
  });
}
