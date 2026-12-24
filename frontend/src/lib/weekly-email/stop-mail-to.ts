import "server-only";

import * as Sentry from "@sentry/nextjs";
import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { userLocale } from "@/lib/email/email-copy";
import { switchWeeklyEmail } from "@/lib/weekly-email/switch-by-link";

/** For an address Resend no longer sends to; most belong to nobody here, as the account is shared with other mail. */
export async function stopMailTo(address: string, origin: string) {
  const [account] = await db
    .select({ id: user.id, locale: user.locale })
    .from(user)
    .where(eq(sql`lower(${user.email})`, address.toLowerCase()))
    .limit(1);
  if (!account) return;

  await switchWeeklyEmail(account.id, {
    isOn: false,
    reason: "BOUNCE",
    locale: userLocale(account),
  });

  // The person can no longer get a sign-in or password email either, so the owner has to hear of it.
  Sentry.withScope((scope) => {
    // The request holds the address.
    scope.addEventProcessor((event) => ({ ...event, request: undefined }));
    scope.setUser({ id: account.id });
    scope.setTag("origin", origin);
    scope.captureMessage("An account's address takes no more mail", "warning");
  });
}
