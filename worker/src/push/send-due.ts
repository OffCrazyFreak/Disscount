import type pg from "pg";

import { toZagrebDate } from "../zagreb-date.js";
import { claimDue, type IDue } from "./claim-due.js";
import { composeMessage } from "./compose-message.js";
import type { Deliver, IDevice, Outcome } from "./deliver.js";
import { pushPayload } from "./payload.js";
import { PUSH_LOCALES } from "./push-texts.js";
import {
  forgetOldDays,
  recordOutcomes,
  releaseDay,
  type ISent,
} from "./record-outcomes.js";

export type SendCounts = Record<Outcome, number> & { people: number };

interface ISendOptions {
  deliver: Deliver;
  /** The address a tap opens. */
  site: string;
  now?: Date;
}

// So few that a crash after the claim costs few people their message of the day.
const PEOPLE_AT_A_TIME = 50;

const SENDS_AT_A_TIME = 20;

const DEVICES = `
  SELECT id, user_id AS "userId", endpoint, p256dh, auth, locale FROM app.push_subscription
  WHERE user_id = ANY($1::uuid[]) ORDER BY user_id, id`;

async function sendTo(
  devices: IDevice[],
  due: IDue[],
  { deliver, site }: ISendOptions,
  today: string,
): Promise<ISent[]> {
  const newsOf = new Map(due.map(({ userId, news }) => [userId, news]));
  const waiting = [...devices];
  const sent: ISent[] = [];

  async function sendNext() {
    for (let device = waiting.pop(); device; device = waiting.pop()) {
      const locale =
        PUSH_LOCALES.find((known) => known === device!.locale) ?? "hr";
      const message = composeMessage(newsOf.get(device.userId)!, locale, today);
      const payload = pushPayload(message, { site, locale, day: today });

      sent.push({ device, outcome: await deliver(device, payload) });
    }
  }

  await Promise.all(Array.from({ length: SENDS_AT_A_TIME }, sendNext));

  return sent;
}

/** Sends everyone whose hour has come their one message of the day, a few people at a time. */
export async function sendDue(
  pool: pg.Pool,
  options: ISendOptions,
): Promise<SendCounts> {
  const now = options.now ?? new Date();
  const today = toZagrebDate(now);
  const counts: SendCounts = {
    people: 0,
    delivered: 0,
    gone: 0,
    unavailable: 0,
    busy: 0,
    refused: 0,
  };

  await forgetOldDays(pool, today);

  for (;;) {
    const due = await claimDue(pool, { now, today, limit: PEOPLE_AT_A_TIME });

    if (due.length === 0) return counts;

    const { rows } = await pool.query<IDevice>(DEVICES, [
      due.map(({ userId }) => userId),
    ]);
    const sent = await sendTo(rows, due, options, today);
    counts.people += due.length;
    for (const { outcome } of sent) counts[outcome] += 1;

    // A wrong key is refused everywhere, so everyone keeps their message until it is right.
    if (sent.length > 0 && sent.every(({ outcome }) => outcome === "refused")) {
      await releaseDay(
        pool,
        due.map(({ userId }) => userId),
        today,
      );
      return counts;
    }

    await recordOutcomes(pool, sent, today);
  }
}
