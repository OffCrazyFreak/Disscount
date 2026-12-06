import * as Sentry from "@sentry/node";

import { fetchArchiveList } from "./archive/list.js";
import { loadConfig } from "./config.js";
import { pingHealthcheck } from "./healthcheck.js";
import { log } from "./log.js";
import { runOnce } from "./run.js";
import { createR2Store } from "./storage/r2.js";

async function main() {
  const config = loadConfig();

  if (config.sentryDsn) {
    Sentry.init({
      dsn: config.sentryDsn,
      environment: config.sentryEnvironment,
    });
  }

  if (!config.storage) {
    log.info("prices storage off: PRICES_R2_* is blank, nothing to do");
    return;
  }

  try {
    const outcome = await runOnce({
      store: createR2Store(config.storage),
      workDir: config.workDir,
      now: () => new Date(),
      fetchArchiveList: () => fetchArchiveList(),
    });

    log.info("run finished", { outcome });
    await pingHealthcheck(config.healthchecksPingKey, "success");
  } catch (error) {
    log.error("run failed", { error: String(error) });
    Sentry.captureException(error);
    await pingHealthcheck(config.healthchecksPingKey, "fail");
    process.exitCode = 1;
  } finally {
    await Sentry.close(5_000);
  }
}

await main();
