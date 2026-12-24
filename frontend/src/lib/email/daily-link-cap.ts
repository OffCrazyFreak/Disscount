import type { EmailKind } from "@/lib/email/email-copy";

// Resend's free plan sends 100 a day; capping links anyone can ask for at 80 keeps 20 for mail to signed-in accounts.
export const DAILY_LINK_EMAIL_CAP = 80;

// Sent to whatever address a stranger types in, so a flood of these is what could spend the day's quota.
export const DAILY_CAPPED_KINDS: ReadonlySet<EmailKind> = new Set([
  "verification",
  "newAddress",
  "passwordReset",
  "setPassword",
  "accountExists",
  "completeSignUp",
]);

// Any signed-in account can ask for these, so they stop here and leave the last 10 for notices of a changed account.
export const DAILY_SIGNED_IN_EMAIL_CAP = 90;

export class DailyLinkCapReachedError extends Error {
  override name = "DailyLinkCapReachedError";
}
