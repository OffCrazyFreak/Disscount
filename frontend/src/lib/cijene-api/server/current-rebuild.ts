import "server-only";

import { fetchOwnSearchVersion } from "@/lib/cijene-api/server/own-prices";

// Asked at most once a minute, the browser's own check being every 5 minutes.
const CHECK_EVERY_MS = 60 * 1000;

let last: { checkedAt: number; rebuiltAt: Promise<string> } | undefined;

/** The backend's last search rebuild, which tells cached prices from an older import apart; "unknown" if it fails. */
export function currentRebuild(now = Date.now()): Promise<string> {
  if (last && now - last.checkedAt < CHECK_EVERY_MS) return last.rebuiltAt;

  const rebuiltAt = fetchOwnSearchVersion()
    .then(({ data }) => data.rebuiltAt)
    .catch(() => "unknown");

  last = { checkedAt: now, rebuiltAt };

  return rebuiltAt;
}
