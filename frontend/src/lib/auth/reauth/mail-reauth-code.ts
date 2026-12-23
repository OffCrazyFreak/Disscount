import "server-only";

import { randomUUID } from "node:crypto";
import type { User } from "better-auth";
import { APIError } from "better-auth/api";

import { DAILY_EMAIL_LIMIT } from "@/lib/auth/reauth/security-policy";
import { emailService } from "@/lib/email";
import { DailyLinkCapReachedError } from "@/lib/email/daily-link-cap";
import { userLocale } from "@/lib/email/email-copy";
import { RecipientCapReachedError } from "@/lib/email/recipient-send-cap";

/** Fails with a code the dialog can explain, so the caller stores no code that nobody received. */
export async function mailReauthCode(user: User, code: string) {
  try {
    await emailService.sendReauthCode({
      to: user.email,
      locale: userLocale(user),
      code,
      codeId: randomUUID(),
    });
  } catch (error) {
    if (error instanceof RecipientCapReachedError) {
      throw new APIError("TOO_MANY_REQUESTS", {
        code: "EMAIL_LIMIT",
        message: "Too many emails to this address, try again later",
      });
    }
    if (error instanceof DailyLinkCapReachedError) {
      throw new APIError("TOO_MANY_REQUESTS", {
        code: DAILY_EMAIL_LIMIT,
        message: "No more emails today, try again tomorrow",
      });
    }
    throw new APIError("INTERNAL_SERVER_ERROR", {
      code: "CODE_SEND_FAILED",
      message: "Failed to send the code",
    });
  }
}
