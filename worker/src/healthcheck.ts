import { log } from "./log.js";

const SUFFIX = { success: "", fail: "/fail" } as const;

// healthchecks.io, the same project and ping key as the backup sidecar; the check is made on first ping.
export async function pingHealthcheck(
  pingKey: string,
  outcome: keyof typeof SUFFIX,
  check = "pingai-prices-worker",
) {
  const url = `https://hc-ping.com/${pingKey}/${check}${SUFFIX[outcome]}?create=1`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
  }).catch((error: unknown) => {
    log.warn("healthcheck ping failed", { error: String(error) });
  });

  if (response && !response.ok) {
    log.warn("healthcheck ping refused", { status: response.status });
  }
}
