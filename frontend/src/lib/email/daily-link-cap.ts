import type { EmailKind } from "@/lib/email/email-copy";

// Resend's free plan sends 100 a day; capping links anyone can ask for at 80 keeps 20 for security notices and codes.
export const DAILY_LINK_EMAIL_CAP = 80;

// Sent to whatever address a stranger types in, so a flood of these is what could spend the day's quota.
export const DAILY_CAPPED_KINDS: ReadonlySet<EmailKind> = new Set([
  "verification",
  "passwordReset",
  "setPassword",
  "accountExists",
  "completeSignUp",
]);

export interface IDailySendCount {
  sentInLastDay(): Promise<number>;
}

export class DailyLinkCapReachedError extends Error {
  override name = "DailyLinkCapReachedError";
}
