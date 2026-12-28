import "server-only";

import { eq } from "drizzle-orm";
import { render, toPlainText } from "react-email";

import { CONTACT_EMAIL } from "@/constants/site/contact";
import { db } from "@/db";
import { user } from "@/db/auth-schema";
import WeeklyEmailTemplate from "@/emails/components/weekly-email";
import { localePath } from "@/i18n/locale-path";
import { loadMessages } from "@/i18n/load-messages";
import type { AppLocale } from "@/i18n/locales";
import type hrMessages from "@/i18n/messages/hr";
import { userLocale } from "@/lib/email/email-copy";
import type { IEmailProvider, IEmailResult } from "@/lib/email/provider";
import { recipientSendLog } from "@/lib/email/recipient-send-log";
import { appUrl } from "@/lib/env";
import { withPrivateRequest } from "@/lib/sentry/with-private-request";
import { zagrebClock } from "@/lib/store-hours/zagreb-clock";
import { chooseRows } from "@/lib/weekly-email/sending/choose-rows";
import { findPhotos } from "@/lib/weekly-email/sending/find-photos";
import { acceptsWeeklyEmail } from "@/lib/weekly-email/switch-by-link";
import { signOffToken } from "@/lib/weekly-email/link-token";
import type {
  WeeklyEmail,
  WeeklyEmailOutcome,
} from "@/lib/weekly-email/sending/request-schema";
import { weeklyEmailFrom } from "@/lib/weekly-email/sending/weekly-email-copy";

// Resend's free plan sends 100 a day, so this keeps at least 60 for account mail (owner, 2026-12-23).
const DAILY_CAP = 40;

const FULL = new Set(["daily_quota_exceeded", "monthly_quota_exceeded"]);

/** Null when it may have gone out, so nobody gets it twice. */
function outcomeOf({
  error,
  errorName,
  errorStatus,
}: IEmailResult): WeeklyEmailOutcome | null {
  if (!error) return "sent";
  if (errorName && FULL.has(errorName)) return "full";
  if (errorStatus === 429) return "later";
  if (!errorStatus || errorStatus < 400 || errorStatus >= 500) return null;

  // The first try is still running, so nothing is known yet.
  if (errorName === "concurrent_idempotent_requests") return null;
  // 409: this week's email was sent before, with other words.
  if (errorStatus === 409) return "skipped";

  const isAboutThisOne =
    errorName === "validation_error" && [400, 422].includes(errorStatus);

  return isAboutThisOne ? "skipped" : "refused";
}

/** The error's name and never its message, which can hold the address. */
function reportError({ errorName, errorStatus }: IEmailResult) {
  withPrivateRequest((scope) =>
    scope
      .setTags({
        flow: "weekly-email",
        emailError: errorName ?? "none",
        emailStatus: errorStatus ?? "none",
      })
      .captureMessage("Resend did not take a weekly email", "error"),
  );
}

function linksOf(userId: string, locale: AppLocale) {
  const token = signOffToken(userId);
  const page = localePath(locale, `/unsubscribe?token=${token}`);
  const oneClick = `/api/weekly-email/unsubscribe?token=${token}&lang=${locale}`;

  return {
    unsubscribeUrl: `${appUrl()}${page}`,
    headers: {
      "List-Unsubscribe": `<${appUrl()}${oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

function shownProducts({ offers }: WeeklyEmail): Set<string> {
  return new Set(
    chooseRows(offers).shops.flatMap((shop) =>
      shop.offers.map(({ drop }) => drop.productKey),
    ),
  );
}

async function recipient(userId: string) {
  const [account] = await db
    .select({
      email: user.email,
      emailVerified: user.emailVerified,
      locale: user.locale,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  return account;
}

async function stillEligible(userId: string, address: string) {
  const [account, enabled] = await Promise.all([
    recipient(userId),
    acceptsWeeklyEmail(userId),
  ]);
  return enabled && account?.emailVerified && account.email === address;
}

/** Finds the address and language the worker never learns, and sends. */
export async function sendWeeklyEmail(
  email: WeeklyEmail,
  provider: IEmailProvider,
): Promise<WeeklyEmailOutcome | null> {
  // Before the address is read, because these take seconds and the address may change meanwhile.
  const photos = await findPhotos(shownProducts(email));
  const account = await recipient(email.userId);
  if (!account?.emailVerified) return "skipped";

  const locale = userLocale(account);
  const { unsubscribeUrl, headers } = linksOf(email.userId, locale);
  const { subject, props } = weeklyEmailFrom(email, {
    locale,
    messages: (await loadMessages(locale)) as typeof hrMessages,
    today: zagrebClock(new Date()).date,
    photos,
    unsubscribeUrl,
  });
  const react = WeeklyEmailTemplate(props);
  // Without the address of each product, which would break its line.
  const text = toPlainText(
    await render(WeeklyEmailTemplate({ ...props, isText: true })),
    {
      selectors: [
        {
          selector: "a[data-row]",
          format: "anchor",
          options: { ignoreHref: true },
        },
      ],
    },
  );

  // One key per person and week, for the provider and for the send limit.
  const sendKey = `weekly-email/${email.userId}/${email.weekStart}`;
  const slot = await recipientSendLog.tryReserve(
    account.email,
    DAILY_CAP,
    sendKey,
  );
  if (slot === "day_full") return "full";
  if (slot === "recipient_full") return "later";

  // A slot an earlier try left stays, because that try may have reached the provider.
  async function giveBack(address: string) {
    if (slot !== "reserved") return;
    await recipientSendLog.release(address, sendKey).catch(() => undefined);
  }

  try {
    if (!(await stillEligible(email.userId, account.email))) {
      await giveBack(account.email);
      return "skipped";
    }
  } catch (error) {
    await giveBack(account.email);
    withPrivateRequest((scope) =>
      scope.setTags({ flow: "weekly-email" }).captureException(error),
    );
    // The next person would get the same answer, so the worker ends this run and tries again later.
    return "refused";
  }
  const result = await provider.send({
    to: account.email,
    replyTo: CONTACT_EMAIL,
    subject,
    react,
    text,
    headers,
    idempotencyKey: sendKey,
  });
  const outcome = outcomeOf(result);

  if (outcome === null || outcome === "skipped" || outcome === "refused") {
    reportError(result);
  }

  // A 409 says an earlier request under this key was accepted, so its slot stays.
  const nothingWentOut =
    outcome !== "sent" && outcome !== null && result.errorStatus !== 409;
  if (nothingWentOut) await giveBack(account.email);

  return outcome;
}
