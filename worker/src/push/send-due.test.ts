import { readFile } from "node:fs/promises";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { WATCH_TABLES, recordOffers } from "../../test/active-offer.js";
import { startPricesDatabase } from "../../test/postgres.js";

import { claimDue } from "./claim-due.js";
import type { IDevice, Outcome } from "./deliver.js";
import { forgetOldDays, isNobodyReached } from "./record-outcomes.js";
import { sendDue } from "./send-due.js";

const ANA = "00000000-0000-0000-0000-000000000001";
const IVO = "00000000-0000-0000-0000-000000000002";

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;
let sent: { device: IDevice; title: string }[];

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  await pool.query(WATCH_TABLES);

  for (const file of [
    "V38__price_alerts.sql",
    "V39__one_table_for_all_messages.sql",
    "V44__push_notifications.sql",
    "V49__push_tried_again.sql",
  ]) {
    const migration = new URL(
      `../../../backend/src/main/resources/db/migration/${file}`,
      import.meta.url,
    );

    await pool.query(await readFile(migration, "utf8"));
  }
}, 120_000);

afterAll(async () => {
  await pool?.end();
  await container?.stop();
}, 60_000);

beforeEach(async () => {
  sent = [];
  await pool.query(`
    TRUNCATE app.app_user, app.pinned_store, app.watchlist_item, app.notification, app.push_subscription, app.push_message, app.alert_settings, app.alert_run CASCADE;
    INSERT INTO app.app_user (id) VALUES ('${ANA}'), ('${IVO}');`);
  await device(ANA, "phone");
  await offer(ANA, "Maslac");
});

function device(userId: string, name: string) {
  return pool.query(
    `INSERT INTO app.push_subscription (id, user_id, session_id, endpoint, p256dh, auth, locale, created_at, last_seen_at)
     VALUES (gen_random_uuid(), $1, gen_random_uuid(), $2, 'key', 'auth', 'hr', now(), now())`,
    [userId, name],
  );
}

/** Times are Zagreb's, one hour ahead of the UTC the table holds in December. */
async function offer(
  userId: string,
  name: string,
  newsAt = "2026-12-24 09:40",
) {
  await pool.query(
    "INSERT INTO app.watchlist_item (user_id, product_api_id) VALUES ($1, $2)",
    [userId, name],
  );
  await recordOffers(pool);
  await pool.query(
    `INSERT INTO app.notification (user_id, kind, subject, data, created_at, news_at)
     VALUES ($1, 'PRICE_DROP', $2::text, jsonb_build_object('name', $2::text, 'sizeAmount', NULL, 'sizeUnit', NULL, 'usualCents', 289,
       'priceDate', '2026-12-24', 'shops', '[{"chain":"konzum","avgCents":219,"lowestCents":219,"isSale":true}]'::jsonb),
       now(), $3::timestamp - interval '1 hour')`,
    [userId, name, newsAt],
  );
}

function noonPrices() {
  return pool.query(
    `INSERT INTO app.alert_run (data_date, version_updated, watches, alerts)
     VALUES ('2026-12-24', '2026-12-24 11:05+01', 1, 1)`,
  );
}

function hour(userId: string, pushHour: number) {
  return pool.query(
    "INSERT INTO app.alert_settings (user_id, push_on, push_hour) VALUES ($1, true, $2)",
    [userId, pushHour],
  );
}

async function run(
  time: string,
  outcome: Outcome | ((to: IDevice) => Outcome) = "delivered",
  date = "2026-12-24",
) {
  const before = sent.length;
  await sendDue(pool, {
    site: "https://pingai.example",
    now: new Date(`${date}T${time}:00+01:00`),
    async deliver(to, payload) {
      const { notification } = JSON.parse(payload) as {
        notification: { title: string };
      };
      sent.push({ device: to, title: notification.title });
      return typeof outcome === "function" ? outcome(to) : outcome;
    },
  });

  return sent
    .slice(before)
    .map(({ device: to, title }) => `${to.endpoint}: ${title}`)
    .toSorted();
}

describe("sendDue", () => {
  it("waits at noon for the noon prices, but not past two", async () => {
    expect(await run("11:54")).toEqual([]);
    expect(await run("12:04")).toEqual([]);

    await noonPrices();
    expect(await run("12:14")).toEqual(["phone: Maslac"]);
  });

  it("goes out at two without the noon prices", async () => {
    expect(await run("13:54")).toEqual([]);
    expect(await run("14:04")).toEqual(["phone: Maslac"]);
  });

  it("sends at the person's own hour to every device, once a day, and what comes later the day after", async () => {
    await hour(ANA, 18);
    await device(ANA, "laptop");

    expect(await run("17:54")).toEqual([]);
    expect(await run("18:04")).toEqual(["laptop: Maslac", "phone: Maslac"]);

    await offer(ANA, "Kava", "2026-12-24 20:40");
    expect(await run("20:44")).toEqual([]);
    expect(await run("18:04", "delivered", "2026-12-25")).toEqual([
      "laptop: Kava",
      "phone: Kava",
    ]);
  });

  it("catches up later the same day, never at night", async () => {
    await hour(ANA, 8);

    expect(await run("22:04")).toEqual([]);
    expect(await run("21:54")).toEqual(["phone: Maslac"]);
  });

  it("keeps a tried day when its offer waits to be checked", async () => {
    await hour(ANA, 8);
    await pool.query(
      "INSERT INTO app.push_message (user_id, local_date, claimed_at, is_held) VALUES ($1, '2026-12-24', '2026-12-24 06:00', true)",
      [ANA],
    );
    await pool.query("UPDATE app.watchlist_item SET threshold_value = 40");

    expect(await run("09:04")).toEqual([]);
    const { rows } = await pool.query("SELECT is_held FROM app.push_message");
    expect(rows).toEqual([{ is_held: true }]);
  });

  it("looks past people whose offers wait to be checked", async () => {
    await hour(ANA, 8);
    await hour(IVO, 8);
    await offer(IVO, "Kava");
    await device(IVO, "tablet");
    await pool.query(
      "UPDATE app.watchlist_item SET threshold_value = 40 WHERE user_id = $1",
      [ANA],
    );

    // One at a time, so the waiting person can fill a whole batch.
    for (let attempt = 0; attempt < 8; attempt++) {
      const due = await claimDue(pool, {
        now: new Date("2026-12-24T09:04:00+01:00"),
        today: "2026-12-24",
        limit: 1,
      });
      expect(due.map(({ userId }) => userId)).toEqual([IVO]);
      await pool.query(
        "DELETE FROM app.push_message; UPDATE app.notification SET pushed_on = NULL",
      );
    }
  });

  it("waits for changed thresholds to be recalculated", async () => {
    await hour(ANA, 8);
    await pool.query("UPDATE app.watchlist_item SET threshold_value = 40");
    expect(await run("09:04")).toEqual([]);
    await recordOffers(pool);
    expect(await run("09:14")).toHaveLength(1);
  });

  it("stays silent about news that was seen, ended, opened silently or is older than yesterday", async () => {
    await hour(ANA, 8);
    await offer(ANA, "Vidjeno");
    await offer(ANA, "Gotovo");
    await offer(ANA, "Tiho");
    await offer(ANA, "Staro", "2026-12-22 23:50");
    await pool.query(`
      UPDATE app.notification SET seen_at = now() WHERE subject IN ('Vidjeno', 'Maslac');
      UPDATE app.notification SET ended_at = now() WHERE subject = 'Gotovo';
      UPDATE app.notification SET news_at = NULL WHERE subject = 'Tiho';`);

    expect(await run("12:14")).toEqual([]);

    await offer(ANA, "Jucer", "2026-12-23 00:10");
    expect(await run("12:14")).toEqual(["phone: Jucer"]);
  });

  it("reaches each person once when two runs meet", async () => {
    await hour(ANA, 8);
    await hour(IVO, 8);
    await device(IVO, "tablet");
    await offer(IVO, "Ulje");

    await Promise.all([run("09:04"), run("09:04")]);

    expect(sent.map(({ title }) => title).toSorted()).toEqual([
      "Maslac",
      "Ulje",
    ]);
  });

  it("forgets a device that is gone, and one that failed five days in a row", async () => {
    await hour(ANA, 8);
    await device(ANA, "laptop");
    await pool.query(`
      UPDATE app.push_subscription SET failures = 4, failing_since = (now() AT TIME ZONE 'UTC') - interval '4 days'
      WHERE endpoint = 'laptop'`);

    await run("09:04", "unavailable");
    expect(await endpoints()).toEqual(["phone"]);

    await offer(ANA, "Kava", "2026-12-25 08:40");
    await run("09:04", "gone", "2026-12-25");
    expect(await endpoints()).toEqual([]);
  });

  it("forgets the days older than ninety", async () => {
    await pool.query(`
      INSERT INTO app.push_message (user_id, local_date, claimed_at)
      VALUES ('${ANA}', '2026-09-01', now()), ('${ANA}', '2026-12-01', now())`);

    await forgetOldDays(pool, "2026-12-24");

    const { rows } = await pool.query(
      "SELECT local_date::text AS day FROM app.push_message",
    );
    expect(rows).toEqual([{ day: "2026-12-01" }]);
  });

  it("stays silent about a product no longer watched", async () => {
    await hour(ANA, 8);
    await pool.query("UPDATE app.watchlist_item SET deleted_at = now()");

    expect(await run("09:04")).toEqual([]);
  });

  it("skips a device forgotten while others were being sent", async () => {
    await hour(ANA, 8);
    await pool.query(`
      INSERT INTO app.push_subscription (id, user_id, endpoint, p256dh, auth, locale, created_at, last_seen_at)
        SELECT gen_random_uuid(), '${ANA}', 'more-' || n, 'key', 'auth', 'hr', now(), now() FROM generate_series(1, 40) n;`);

    let calls = 0;
    await sendDue(pool, {
      site: "https://pingai.example",
      now: new Date("2026-12-24T09:04:00+01:00"),
      async deliver() {
        calls += 1;
        await pool.query("DELETE FROM app.push_subscription");
        return "delivered";
      },
    });

    expect(calls).toBeLessThanOrEqual(20);
  });

  it("gives the day back when our key is refused, whatever else went wrong", async () => {
    await hour(ANA, 8);
    await device(ANA, "laptop");
    await device(ANA, "tablet");

    await run("09:04", ({ endpoint }) =>
      endpoint === "phone"
        ? "refused"
        : endpoint === "laptop"
          ? "gone"
          : "unavailable",
    );

    expect(await run("09:14")).toEqual(["phone: Maslac", "tablet: Maslac"]);
  });

  it.each(["unavailable", "busy"] as const)(
    "tries again an hour later when the push service is %s, until one message arrives",
    async (outcome) => {
      await hour(ANA, 8);

      await run("09:04", outcome);
      expect(await run("09:54")).toEqual([]);
      expect(await run("10:04", outcome)).toEqual(["phone: Maslac"]);
      expect(await run("11:04")).toEqual(["phone: Maslac"]);
      expect(await run("12:14")).toEqual([]);
    },
  );

  it("does not try again when one of the person's devices got it", async () => {
    await hour(ANA, 8);
    await device(ANA, "laptop");

    await run("09:04", ({ endpoint }) =>
      endpoint === "laptop" ? "unavailable" : "delivered",
    );

    expect(await run("10:14")).toEqual([]);
  });

  it("reaches a person once when two runs try again together", async () => {
    await hour(ANA, 8);
    await run("09:04", "unavailable");
    sent = [];

    await Promise.all([run("10:14"), run("10:14")]);

    expect(sent).toHaveLength(1);
  });

  it.each(["unavailable", "busy"] as const)(
    "reports the day also when the last device was forgotten or only %s",
    async (outcome) => {
      await hour(ANA, 8);
      await pool.query(
        "UPDATE app.push_subscription SET failures = 4, failing_since = (now() AT TIME ZONE 'UTC') - interval '4 days'",
      );

      await run("09:04", outcome);

      expect(await isNobodyReached(pool, "2026-12-24")).toBe(true);
    },
  );

  it("stays quiet about one unreachable phone when others got theirs, on its later tries too", async () => {
    await hour(ANA, 8);
    await hour(IVO, 8);
    await device(IVO, "tablet");
    await offer(IVO, "Ulje");
    const isMissed = () => isNobodyReached(pool, "2026-12-24");

    await run("08:04", ({ endpoint }) =>
      endpoint === "tablet" ? "delivered" : "unavailable",
    );
    expect(await isMissed()).toBe(false);

    await run("09:04", "unavailable");
    expect(await isMissed()).toBe(false);
  });

  it("reports a day on which nobody was reached until somebody is, and never for a phone that is gone", async () => {
    const isMissed = () => isNobodyReached(pool, "2026-12-24");
    await hour(ANA, 8);
    expect(await isMissed()).toBe(false);

    await run("09:04", "unavailable");
    await run("09:14");
    expect(await isMissed()).toBe(true);

    await run("10:14");
    expect(await isMissed()).toBe(false);

    await pool.query("TRUNCATE app.push_message");
    await offer(ANA, "Kava");
    await run("11:14", "gone");
    expect(await isMissed()).toBe(false);
  });

  it("counts a day of failed tries as one failure for each device", async () => {
    await hour(ANA, 8);
    await device(ANA, "tablet");

    await run("09:04", ({ endpoint }) =>
      endpoint === "tablet" ? "busy" : "unavailable",
    );
    await run("10:04", "unavailable");
    await run("11:04", "unavailable");

    expect(await failures()).toEqual([1, 1]);
  });

  it("blames no device while our key is refused, however often that is tried", async () => {
    await hour(ANA, 8);
    await device(ANA, "tablet");

    for (const time of ["09:04", "09:14", "09:24"]) {
      await run(time, ({ endpoint }) =>
        endpoint === "tablet" ? "refused" : "unavailable",
      );
    }

    expect(await failures()).toEqual([0, 0]);
  });

  it("counts a refusal against a device when the others got theirs", async () => {
    await hour(ANA, 8);
    await device(ANA, "laptop");

    await run("09:04", ({ endpoint }) =>
      endpoint === "laptop" ? "refused" : "delivered",
    );

    const { rows } = await pool.query(
      "SELECT endpoint, failures FROM app.push_subscription ORDER BY endpoint",
    );
    expect(rows).toEqual([
      { endpoint: "laptop", failures: 1 },
      { endpoint: "phone", failures: 0 },
    ]);
  });

  it("counts a refusal against a device alone in its run once others got theirs that day", async () => {
    await hour(ANA, 8);
    await run("09:04");
    await hour(IVO, 10);
    await device(IVO, "tablet");
    await offer(IVO, "Ulje");

    await run("10:04", "refused");
    expect(await run("10:14")).toEqual([]);

    const { rows } = await pool.query(
      "SELECT failures FROM app.push_subscription WHERE endpoint = 'tablet'",
    );
    expect(rows).toEqual([{ failures: 1 }]);
  });

  it("holds our own mistake against no device, and stops after the first people", async () => {
    await pool.query(`
      INSERT INTO app.app_user (id) SELECT ('00000000-0000-0000-0001-' || lpad(n::text, 12, '0'))::uuid FROM generate_series(1, 60) n;
      INSERT INTO app.push_subscription (id, user_id, endpoint, p256dh, auth, locale, created_at, last_seen_at)
        SELECT gen_random_uuid(), id, id::text, 'key', 'auth', 'hr', now(), now() FROM app.app_user WHERE id::text LIKE '%-0001-%';
      INSERT INTO app.notification (user_id, kind, subject, data, created_at, news_at)
        SELECT u.id, n.kind, n.subject, n.data, n.created_at, n.news_at FROM app.app_user u, app.notification n WHERE u.id::text LIKE '%-0001-%';
      INSERT INTO app.watchlist_item (user_id, product_api_id) SELECT id, 'Maslac' FROM app.app_user WHERE id::text LIKE '%-0001-%';`);
    await recordOffers(pool);
    await noonPrices();

    await run("12:14", "refused");
    expect(sent).toHaveLength(50);
    expect(await endpoints()).toHaveLength(61);

    await run("12:24");
    expect(sent).toHaveLength(50 + 61);
  });
});

async function failures() {
  const { rows } = await pool.query<{ failures: number }>(
    "SELECT failures FROM app.push_subscription ORDER BY endpoint",
  );

  return rows.map((row) => row.failures);
}

async function endpoints() {
  const { rows } = await pool.query<{ endpoint: string }>(
    "SELECT endpoint FROM app.push_subscription ORDER BY endpoint",
  );

  return rows.map(({ endpoint }) => endpoint);
}
