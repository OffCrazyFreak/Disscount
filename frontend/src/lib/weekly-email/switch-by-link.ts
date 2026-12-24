import "server-only";

import { z } from "zod";

import type { AppLocale } from "@/i18n/locales";
import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { signServerToken } from "@/lib/auth";

// Shared with the backend's TokenPurpose, which lets it open only /api/email/link.
const PURPOSE = "email-link";
const TOKEN_TTL_SECONDS = 60;
const TIMEOUT_MS = 10_000;

/** The day the words around the switch were last changed; saved with each choice (docs/EMAIL.md). */
const TEXT_VERSION = "2026-12-24";

const responseSchema = z.object({ wasChanged: z.boolean() });

interface ISwitchByLink {
  isOn: boolean;
  reason: "EMAIL_LINK" | "BOUNCE";
  locale: AppLocale;
}

/** Changes the weekly email's switch for someone who is not signed in; answers whether it stood the other way. */
export async function switchWeeklyEmail(
  userId: string,
  change: ISwitchByLink,
): Promise<boolean> {
  const issuedAt = Math.floor(Date.now() / 1000);
  // Without an email claim, as in erase-backend-account.ts, or the backend would create a profile.
  const token = await signServerToken({
    sub: userId,
    purpose: PURPOSE,
    iat: issuedAt,
    exp: issuedAt + TOKEN_TTL_SECONDS,
  });

  const response = await fetch(`${BACKEND_ORIGIN}/api/email/link/switch`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ ...change, textVersion: TEXT_VERSION }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Weekly email switch failed: ${response.status}`);
  }

  return responseSchema.parse(await response.json()).wasChanged;
}
