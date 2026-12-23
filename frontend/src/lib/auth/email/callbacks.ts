import * as Sentry from "@sentry/nextjs";
import { and, eq, ne } from "drizzle-orm";

import { db } from "@/db";
import { account, session, user } from "@/db/auth-schema";
import { readVerificationToken } from "@/lib/auth/email/verification-token";
import {
  cancelEmailChanges,
  cancelResetLinks,
} from "@/lib/auth/email/pending-email-change";
import type { AppLocale } from "@/i18n/locales";
import { localePath } from "@/i18n/locale-path";
import { emailService } from "@/lib/email";
import {
  claimResetEmail,
  claimVerificationEmail,
} from "@/lib/auth/email/email-link-marker";

// One token mechanism, two wordings: "set" for OAuth-only accounts, "reset" otherwise.
export async function dispatchResetPasswordEmail(
  userId: string,
  email: string,
  url: string,
  token: string,
  locale: AppLocale,
) {
  // A live link already sits in the inbox: a repeat costs the address none of its email cap.
  const release = await claimResetEmail(userId, token);
  if (!release) return;

  try {
    await sendResetOrSetPassword(userId, email, url, token, locale);
  } catch (error) {
    // The send error is the one worth logging, not a failed release.
    await release().catch(() => {});
    throw error;
  }
}

async function sendResetOrSetPassword(
  userId: string,
  email: string,
  url: string,
  token: string,
  locale: AppLocale,
) {
  const credential = await db
    .select({ id: account.id })
    .from(account)
    .where(
      and(eq(account.userId, userId), eq(account.providerId, "credential")),
    )
    .limit(1);

  if (credential.length > 0) {
    await emailService.sendPasswordReset({ to: email, locale, url, token });
  } else {
    await emailService.sendSetPassword({ to: email, locale, url, token });
  }
}

// Same rule as the reset link: no new verification email while the last one is still live.
export async function dispatchVerificationEmail(
  userId: string,
  email: string,
  url: string,
  token: string,
  locale: AppLocale,
) {
  const release = await claimVerificationEmail(userId, token);
  if (!release) return;

  try {
    await emailService.sendVerificationEmail({
      to: email,
      locale,
      url: withEmailVerifiedLanding(url, locale),
      token,
      isEmailChange: !!readVerificationToken(token).updateTo,
    });
  } catch (error) {
    // The send error is the one worth logging, not a failed release.
    await release().catch(() => {});
    throw error;
  }
}

// A callbackURL on signIn.email would redirect every sign-in, so these links carry the default "/".
function withEmailVerifiedLanding(url: string, locale: AppLocale) {
  const link = new URL(url);
  if (link.searchParams.get("callbackURL") !== "/") return url;

  link.searchParams.set(
    "callbackURL",
    localePath(locale, "/?modal=email-verified"),
  );
  return link.toString();
}

// A reset proves the inbox, so whatever a squatter prepared goes; never throws, as the password is already changed.
export async function secureAccountAfterReset(resetUser: {
  id: string;
  emailVerified: boolean;
}) {
  try {
    // One transaction, so the address is never verified with a squatter's link still on it.
    await db.transaction(async (tx) => {
      await cancelEmailChanges(tx, resetUser.id);
      await cancelResetLinks(tx, resetUser.id);
      if (resetUser.emailVerified) return;

      await tx
        .delete(account)
        .where(
          and(
            eq(account.userId, resetUser.id),
            ne(account.providerId, "credential"),
          ),
        );
      await tx
        .update(user)
        .set({ emailVerified: true })
        .where(eq(user.id, resetUser.id));
      // better-auth ended the sessions before this ran, so a social sign-in in between could have made a new one.
      await tx.delete(session).where(eq(session.userId, resetUser.id));
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : typeof error;
    console.error("Failed to secure the account after reset:", reason);
    Sentry.captureMessage(
      `Securing the account after reset failed: ${reason}`,
      "error",
    );
  }
}

// Reports a linked non-credential account so callers can enforce "one email defines the user".
export async function hasLinkedSocialAccount(userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: account.id })
    .from(account)
    .where(
      and(eq(account.userId, userId), ne(account.providerId, "credential")),
    )
    .limit(1);

  return rows.length > 0;
}

export function logEmailFailure(kind: string) {
  return (error: unknown) => {
    console.error(
      `Failed to send ${kind} email:`,
      error instanceof Error ? error.name : typeof error,
    );
  };
}
