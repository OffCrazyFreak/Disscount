import { log } from "./log.js";

// healthchecks.io, the same project and ping key as the backup sidecar; the check is made on first ping.
export async function pingHealthcheck(
  pingKey: string | undefined,
  outcome: "success" | "fail",
) {
  if (!pingKey) {
    return;
  }

  const suffix = outcome === "fail" ? "/fail" : "";

  try {
    await fetch(
      `https://hc-ping.com/${pingKey}/pingai-prices-worker${suffix}?create=1`,
      {
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch (error) {
    log.warn("healthcheck ping failed", { error: String(error) });
  }
}
