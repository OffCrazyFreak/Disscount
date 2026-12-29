import { readFile } from "node:fs/promises";

import type { StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import type pg from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { WATCH_TABLES, recordOffers } from "../../test/active-offer.js";
import { startPricesDatabase } from "../../test/postgres.js";
import { forgetOldWeeks, type IWeeklyEmail } from "./claim-next.js";
import type { HandOverOutcome } from "./hand-over.js";
import { sendDue } from "./send-due.js";

const ANA = "3f2b8c1e-0000-4000-8000-000000000001";
const IVO = "3f2b8c1e-0000-4000-8000-000000000002";
// 2026-12-26 is a Saturday, the day everyone starts with.
const SATURDAY = 6;

let container: StartedPostgreSqlContainer;
let pool: pg.Pool;

beforeAll(async () => {
  ({ container, pool } = await startPricesDatabase());
  await pool.query(WATCH_TABLES);

  for (const file of [
    "V38__price_alerts.sql",
    "V39__one_table_for_all_messages.sql",
    "V44__push_notifications.sql",
    "V45__push_choice_in_the_watch_window.sql",
    "V46__weekly_email_switch.sql",
    "V47__weekly_email_sent.sql",
    "V58__weekly_email_window.sql",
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
  await pool.query(`
    TRUNCATE app.app_user, app.pinned_store, app.watchlist_item, app.notification, app.alert_settings, app.email_message, app.alert_run CASCADE;
    INSERT INTO app.app_user (id) VALUES ('${ANA}'), ('${IVO}');`);
  await wants(ANA);
  await offer(ANA, "Maslac");
});

function wants(
  userId: string,
  { day = SATURDAY, since = "2026-12-01", isOn = true } = {},
) {
  return pool.query(
    `INSERT INTO app.alert_settings (user_id, push_hour, email_on, email_day, email_since) VALUES ($1, 12, $2, $3, $4)
     ON CONFLICT (user_id) DO UPDATE SET email_on = $2, email_day = $3, email_since = $4`,
    [userId, isOn, day, since],
  );
}

async function offer(userId: string, name: string, newsAt = "2026-12-24") {
  await pool.query(
    "INSERT INTO app.watchlist_item (user_id, product_api_id) VALUES ($1, $2)",
    [userId, name],
  );
  await recordOffers(pool);
  await pool.query(
    `INSERT INTO app.notification (user_id, kind, subject, data, created_at, news_at)
     VALUES ($1, 'PRICE_DROP', $2::text, jsonb_build_object('name', $2::text), now(), $3::timestamp)`,
    [userId, name, newsAt],
  );
}

function card(userId: string, expiresOn: string) {
  return pool.query(
    `INSERT INTO app.notification (user_id, kind, subject, data, created_at, news_at)
     VALUES ($1, 'CARD_EXPIRY', 'card', jsonb_build_object('cardName', 'dm', 'expiresOn', $2::text), now(), '2026-12-24')`,
    [userId, expiresOn],
  );
}

/** Runs once, in Croatia's winter unless told otherwise, and answers what was handed over. */
async function run(
  time: string,
  answer: HandOverOutcome | ((to: string) => HandOverOutcome) = "sent",
  offset = "+01:00",
  pricesOf = time.slice(0, 10),
) {
  await pool.query(
    `INSERT INTO app.alert_run (data_date, version_updated, watches, alerts)
     VALUES ($1, now(), 0, 0) ON CONFLICT DO NOTHING`,
    [pricesOf],
  );

  const handed: IWeeklyEmail[] = [];
  const counts = await sendDue(pool, {
    now: new Date(`${time}:00${offset}`),
    wait: async () => undefined,
    async handOver(email) {
      handed.push(email);
      return typeof answer === "function" ? answer(email.userId) : answer;
    },
  });

  return { handed, counts, people: handed.map(({ userId }) => userId) };
}

describe("sendDue", () => {
  it("sends once on the person's day, with what they have not seen", async () => {
    await offer(ANA, "Kruh");
    await pool.query(
      "UPDATE app.notification SET seen_at = now() WHERE subject = 'Kruh'",
    );
    await card(ANA, "2026-12-31");

    const { handed } = await run("2026-12-26T09:08");

    expect(handed).toEqual([
      {
        userId: ANA,
        weekStart: "2026-12-21",
        offers: [{ name: "Maslac", productKey: "Maslac" }],
        cards: [expect.objectContaining({ cardName: "dm" })],
      },
    ]);
    expect((await run("2026-12-26T09:18")).people).toEqual([]);
    expect((await run("2026-12-27T09:08")).people).toEqual([]);
  });

  it.each([
    ["before nine", "2026-12-26T08:59"],
    ["from nine in the evening", "2026-12-26T21:00"],
  ])("sends nothing %s", async (_, time) => {
    expect((await run(time)).people).toEqual([]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ["the switch is off", () => wants(ANA, { isOn: false })],
    [
      "it was turned on after their day",
      () => wants(ANA, { since: "2026-12-27" }),
    ],
    [
      "everything was seen",
      () => pool.query("UPDATE app.notification SET seen_at = now()"),
    ],
    [
      "the offer is over",
      () => pool.query("UPDATE app.notification SET ended_at = now()"),
    ],
    [
      "it opened silently",
      () => pool.query("UPDATE app.notification SET news_at = NULL"),
    ],
    [
      "the news is over a week old",
      () => pool.query("UPDATE app.notification SET news_at = '2026-12-19'"),
    ],
    [
      "the product is no longer watched",
      () => pool.query("UPDATE app.watchlist_item SET deleted_at = now()"),
    ],
    [
      "the account is gone",
      () => pool.query("UPDATE app.app_user SET deleted_at = now()"),
    ],
  ])("sends nothing when %s", async (_, arrange) => {
    await arrange();

    expect((await run("2026-12-27T10:00")).people).toEqual([]);
  });

  it.each([
    ["spring", "2027-03-28", "+02:00", "2027-03-22"],
    ["autumn", "2026-10-25", "+01:00", "2026-10-19"],
  ])(
    "keeps to nine on the Sunday the clocks change in %s",
    async (_, sunday, offset, weekStart) => {
      await wants(ANA, { day: 7, since: "2026-01-01" });
      await pool.query("UPDATE app.notification SET news_at = $1::date - 1", [
        sunday,
      ]);

      expect((await run(`${sunday}T08:59`, "sent", offset)).people).toEqual([]);

      const { handed } = await run(`${sunday}T09:00`, "sent", offset);
      expect(handed).toEqual([expect.objectContaining({ weekStart })]);
    },
  );

  it("sends one email when two runs start together", async () => {
    const runs = await Promise.allSettled([
      run("2026-12-26T09:08"),
      run("2026-12-26T09:08"),
    ]);

    const people = runs.flatMap((one) =>
      one.status === "fulfilled" ? one.value.people : [],
    );
    expect(people).toEqual([ANA]);
  });

  it("leaves out a card that has run out", async () => {
    await card(ANA, "2026-12-25");

    const { handed } = await run("2026-12-26T09:08");
    expect(handed[0]!.cards).toEqual([]);
  });

  it("makes up for a full day on the next ones, the longest wait first", async () => {
    await wants(IVO, { day: 7 });
    await offer(IVO, "Ulje");

    const full = await run("2026-12-26T09:08", "full");
    expect(full.people).toEqual([ANA]);

    const next = await run("2026-12-27T09:08");
    expect(next.people).toEqual([ANA, IVO]);
    expect(next.handed[0]!.weekStart).toBe("2026-12-21");
  });

  it("holds an offer when pinned chains change until the price is checked again", async () => {
    await pool.query(
      "INSERT INTO app.pinned_store VALUES ($1, 'Spar Zagreb')",
      [ANA],
    );
    expect((await run("2026-12-26T09:08")).people).toEqual([]);
    await recordOffers(pool);
    expect((await run("2026-12-26T09:18")).people).toEqual([ANA]);
  });

  it("keeps the whole email back, so a held offer is not passed over", async () => {
    await card(ANA, "2027-01-02");
    await pool.query("UPDATE app.watchlist_item SET threshold_value = 40");
    expect((await run("2026-12-26T09:08")).people).toEqual([]);

    await recordOffers(pool);
    const later = await run("2026-12-26T09:18");
    expect(later.handed[0]!.offers).toHaveLength(1);
    expect(later.handed[0]!.cards).toHaveLength(1);
  });

  it.each([
    ["sent", "sent"],
    ["skipped", "skipped"],
    ["unreachable", "unclear"],
    ["failed", "unclear"],
  ] as const)(
    "asks again after an unclear answer, then %s counts as %s and the week stays taken",
    async (second, counted) => {
      const answers: HandOverOutcome[] = ["unclear"];
      const { counts, people } = await run(
        "2026-12-26T09:08",
        () => answers.shift() ?? second,
      );

      expect(people.slice(0, 2)).toEqual([ANA, ANA]);
      expect(counts[counted]).toBe(1);
      expect((await run("2026-12-26T09:18")).people).toEqual([]);
    },
  );

  it("waits a week when the person's day had no news", async () => {
    await pool.query("UPDATE app.notification SET news_at = '2026-12-28'");

    expect((await run("2026-12-29T09:08")).people).toEqual([]);
    expect((await run("2027-01-02T09:08")).people).toEqual([ANA]);
  });

  it("excludes the exact seven-day limit and a legacy claim timestamp", async () => {
    await pool.query(
      "UPDATE app.notification SET news_at = '2026-12-19 08:08'",
    );
    expect((await run("2026-12-26T09:08")).people).toEqual([]);

    await pool.query(`
      INSERT INTO app.email_message (user_id, week_start, claimed_at)
      VALUES ('${ANA}', '2026-12-14', '2026-12-20 11:00');
      UPDATE app.notification SET news_at = '2026-12-20 11:00'`);
    expect((await run("2026-12-26T09:08")).people).toEqual([]);
  });

  it("keeps the Zagreb cutoff for a mixed late email and the next week", async () => {
    await offer(ANA, "Kruh", "2026-12-26 19:59:59.999999");
    await offer(ANA, "Ulje", "2026-12-26 20:00");
    await offer(ANA, "Sir", "2026-12-26 20:01");

    const late = await run("2026-12-27T09:08");
    expect(late.handed[0]?.offers.map((offer) => offer.name)).toEqual([
      "Kruh",
      "Maslac",
    ]);

    const next = await run("2027-01-02T09:08");
    expect(next.handed[0]?.offers.map((offer) => offer.name)).toEqual([
      "Sir",
      "Ulje",
    ]);
  });

  it("leaves news of the late evening for the next week", async () => {
    await pool.query(
      "UPDATE app.notification SET news_at = '2026-12-26 21:00'",
    );

    expect((await run("2026-12-27T09:08")).people).toEqual([]);
    expect((await run("2027-01-02T09:08")).people).toEqual([ANA]);
  });

  it("waits for the day's prices, until noon at the latest", async () => {
    const yesterday = "2026-12-25";

    expect(
      (await run("2026-12-26T11:58", "sent", "+01:00", yesterday)).people,
    ).toEqual([]);
    expect(
      (await run("2026-12-26T12:08", "sent", "+01:00", yesterday)).people,
    ).toEqual([ANA]);
  });

  it("never sends two close together, as a late one and a new day would", async () => {
    await wants(ANA, { day: 7, since: "2026-12-01" });
    expect((await run("2026-12-28T09:08")).people).toEqual([ANA]);

    await offer(ANA, "Kruh", "2026-12-28 10:00");
    await wants(ANA, { day: 1, since: "2026-12-28" });
    expect((await run("2026-12-28T12:08")).people).toEqual([]);

    await wants(ANA, { day: 7, since: "2026-12-01" });
    expect((await run("2027-01-03T09:08")).people).toEqual([ANA]);
  });

  it("sends the week after a late email too, once four days are over", async () => {
    expect((await run("2026-12-30T09:08")).people).toEqual([ANA]);
    await offer(ANA, "Kruh", "2027-01-01");

    expect((await run("2027-01-02T09:08")).people).toEqual([]);
    expect((await run("2027-01-03T09:08")).handed).toEqual([
      expect.objectContaining({
        weekStart: "2026-12-28",
        offers: [{ name: "Kruh", productKey: "Kruh" }],
      }),
    ]);
  });

  it("goes on past the new year, one email a week", async () => {
    await run("2026-12-26T09:08");
    await offer(ANA, "Kava", "2026-12-31");

    const { handed } = await run("2027-01-02T09:08");
    expect(handed).toEqual([
      expect.objectContaining({
        weekStart: "2026-12-28",
        offers: [{ name: "Kava", productKey: "Kava" }],
      }),
    ]);
  });

  it.each<[HandOverOutcome, boolean]>([
    ["skipped", false],
    ["later", true],
    ["failed", true],
    ["refused", true],
    ["unreachable", true],
    ["unclear", false],
  ])("after %s, tries again: %s", async (outcome, isTriedAgain) => {
    await run("2026-12-26T09:08", outcome);

    expect((await run("2026-12-26T09:18")).people).toEqual(
      isTriedAgain ? [ANA] : [],
    );
  });

  it("passes over one who cannot get it now, and stops where all would fail", async () => {
    await wants(IVO);
    await offer(IVO, "Ulje");

    const later = await run("2026-12-26T09:08", (to) =>
      to === ANA ? "later" : "sent",
    );
    expect(later.people).toEqual([ANA, IVO]);

    await pool.query("TRUNCATE app.email_message");
    expect((await run("2026-12-26T09:18", "unclear")).people).toEqual([
      ANA,
      ANA,
      ANA,
    ]);
  });

  it("forgets the weeks older than ninety days", async () => {
    await pool.query(`
      INSERT INTO app.email_message (user_id, week_start, claimed_at)
      VALUES ('${ANA}', '2026-09-07', now()), ('${ANA}', '2026-12-14', now())`);

    await forgetOldWeeks(pool, "2026-12-26");

    const { rows } = await pool.query(
      "SELECT week_start::text AS week FROM app.email_message",
    );
    expect(rows).toEqual([{ week: "2026-12-14" }]);
  });
});
