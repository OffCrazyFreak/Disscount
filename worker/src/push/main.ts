import { createPool } from "../db/pool.js";
import { tryPushLock } from "../db/run-lock.js";
import { pingHealthcheck } from "../healthcheck.js";
import { log } from "../log.js";
import { toZagrebDate } from "../zagreb-date.js";
import { deliverWith } from "./deliver.js";
import { loadVapidKeys } from "./push-config.js";
import { forgetOldDays } from "./record-outcomes.js";
import { sendDue, type SendCounts } from "./send-due.js";

const CHECK = "pingai-push";

/** One phone out of reach is no alarm; a key of ours that nobody accepts is. */
function isHealthy({ people, delivered, gone, isKeyRefused }: SendCounts) {
  return !isKeyRefused && (people < 5 || delivered + gone > 0);
}

/** Whether the run was healthy; null when this site sends no push. */
async function run(): Promise<boolean | null> {
  const keys = loadVapidKeys();
  const pool = createPool("1min");

  try {
    // Before the keys count, because the privacy policy's 90 days hold after push is taken away too.
    await forgetOldDays(pool, toZagrebDate(new Date()));

    if (!keys) return null;

    const lock = await tryPushLock(pool);

    // Another run still sends, and reports for itself.
    if (!lock) return null;

    try {
      const counts = await sendDue(pool, {
        deliver: deliverWith(keys),
        site: keys.subject,
      });

      if (counts.people > 0) log.info("push messages sent", { ...counts });

      return isHealthy(counts);
    } finally {
      await lock.release();
    }
  } finally {
    await pool.end();
  }
}

const pingKey = process.env.BACKUP_HEALTHCHECKS_PING_KEY;

try {
  const wasHealthy = await run();

  if (wasHealthy === false) log.error("push messages did not go out");
  if (pingKey && wasHealthy !== null) {
    await pingHealthcheck(pingKey, wasHealthy ? "success" : "fail", CHECK);
  }
} catch (error) {
  log.error("push failed", { error: String(error) });
  if (pingKey) await pingHealthcheck(pingKey, "fail", CHECK);
  process.exitCode = 1;
}
