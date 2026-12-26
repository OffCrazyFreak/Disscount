import { createPool } from "../db/pool.js";
import { tryWeeklyEmailLock } from "../db/run-lock.js";
import { pingHealthcheck } from "../healthcheck.js";
import { log } from "../log.js";
import { toZagrebDate } from "../zagreb-date.js";
import { forgetOldWeeks } from "./claim-next.js";
import { handOverWith } from "./hand-over.js";
import { sendDue } from "./send-due.js";

const CHECK = "pingai-weekly-email";

/** Whether the run was healthy; null when there is nothing to say, such as on a site that sends no email. */
async function run(): Promise<boolean | null> {
  const pool = createPool("1min");

  try {
    // Before the secret counts, because the privacy policy's 90 days hold after the email is taken away too.
    await forgetOldWeeks(pool, toZagrebDate(new Date()));

    const secret = process.env.INTERNAL_API_SECRET;
    if (!secret) return null;

    const lock = await tryWeeklyEmailLock(pool);

    // Another run still sends, and reports for itself.
    if (!lock) return null;

    try {
      const counts = await sendDue(pool, { handOver: handOverWith(secret) });

      if (Object.values(counts).some((count) => count > 0)) {
        log.info("weekly emails handed over", { ...counts });
      }
      if (counts.failed + counts.refused + counts.unclear > 0) return false;

      // A deploy restarts the web app, and the next run is ten minutes away.
      return counts.unreachable > 0 ? null : true;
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

  if (wasHealthy === false) log.error("a weekly email did not go out");
  if (pingKey && wasHealthy !== null) {
    await pingHealthcheck(pingKey, wasHealthy ? "success" : "fail", CHECK);
  }
} catch (error) {
  log.error("weekly emails failed", { error: String(error) });
  if (pingKey) await pingHealthcheck(pingKey, "fail", CHECK);
  process.exitCode = 1;
}
