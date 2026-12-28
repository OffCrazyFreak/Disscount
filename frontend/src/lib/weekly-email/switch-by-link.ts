import "server-only";

import { z } from "zod";

import type { AppLocale } from "@/i18n/locales";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { signServerToken } from "@/lib/auth";
import { WEEKLY_EMAIL_TEXT_VERSION } from "@/lib/weekly-email/text-version";

// Shared with the backend's TokenPurpose, which lets it open only /api/email/link.
const PURPOSE = "email-link";
const TOKEN_TTL_SECONDS = 60;
const TIMEOUT_MS = 10_000;

const responseSchema = z.object({ wasChanged: z.boolean() });

interface ISwitchByLink {
  isOn: boolean;
  reason: "EMAIL_LINK" | "BOUNCE";
  locale: AppLocale;
}

async function emailToken(userId: string) {
  const issuedAt = Math.floor(Date.now() / 1000);
  // Without an email claim, as in erase-backend-account.ts, or the backend would create a profile.
  return signServerToken({
    sub: userId,
    purpose: PURPOSE,
    iat: issuedAt,
    exp: issuedAt + TOKEN_TTL_SECONDS,
  });
}

// Short, so a slow last check does not run past the time the worker waits for the whole send.
const CHECK_TIMEOUT_MS = 5_000;

export async function acceptsWeeklyEmail(userId: string): Promise<boolean> {
  const token = await emailToken(userId);
  const response = await fetch(`${BACKEND_ORIGIN}/api/email/link/enabled`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(`Weekly email check failed: ${response.status}`);

  return z.boolean().parse(await response.json());
}

/** Changes the weekly email's switch for someone who is not signed in; answers whether it stood the other way. */
export async function switchWeeklyEmail(
  userId: string,
  change: ISwitchByLink,
): Promise<boolean> {
  const token = await emailToken(userId);
  const response = await fetch(`${BACKEND_ORIGIN}/api/email/link/switch`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...change, textVersion: WEEKLY_EMAIL_TEXT_VERSION }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Weekly email switch failed: ${response.status}`);
  }

  return responseSchema.parse(await response.json()).wasChanged;
}
