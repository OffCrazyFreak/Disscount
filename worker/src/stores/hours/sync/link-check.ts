import { delay, fetchStatus } from "../../http.js";
import type { HoursRepository } from "./hours-repository.js";
import { linksByHost, linkStatusOf } from "./link-status.js";

// The same pace the hours sync keeps on a chain's store pages.
const PAUSE_MS = 1000;

export async function runLinkCheck(
  repository: HoursRepository,
  signal: AbortSignal,
): Promise<void> {
  const groups = linksByHost(await repository.readCheckUrls());

  // Settled, not all: the lease is released only once every host is done.
  const results = await Promise.allSettled(
    groups.map(async (urls) => {
      for (const url of urls) {
        await repository.saveLinkStatus(
          url,
          linkStatusOf(await fetchStatus(url, signal)),
        );
        await delay(PAUSE_MS, signal);
      }
    }),
  );
  const failed = results.find((result) => result.status === "rejected");

  if (failed) throw failed.reason;
}
