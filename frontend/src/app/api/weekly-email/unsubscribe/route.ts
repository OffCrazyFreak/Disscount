import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";

import { localePath } from "@/i18n/locale-path";
import { resolveLocale } from "@/i18n/locales";
import { appUrl } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";
import { readOffToken, signUndoToken } from "@/lib/weekly-email/link-token";
import { switchWeeklyEmail } from "@/lib/weekly-email/switch-by-link";

const NO_STORE = { "Cache-Control": "no-store" };

function answer(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

/** Also the mail app's own button (RFC 8058): no cookie, a shared address, so the token alone counts, unlimited. */
export async function POST(request: Request) {
  if (!serverEnv.UNSUBSCRIBE_SECRET) return answer({ error: "off" }, 503);

  const { searchParams } = new URL(request.url);
  const userId = readOffToken(searchParams.get("token") ?? "");
  if (!userId) return answer({ error: "invalid_link" }, 400);

  try {
    const wasChanged = await switchWeeklyEmail(userId, {
      isOn: false,
      reason: "EMAIL_LINK",
      locale: resolveLocale(searchParams.get("lang")),
    });

    return answer({ undoToken: wasChanged ? signUndoToken(userId) : null });
  } catch (error) {
    Sentry.captureException(error, { tags: { flow: "unsubscribe" } });

    return answer({ error: "failed" }, 503);
  }
}

/** The same address opened in a browser; it changes nothing, because mail scanners open links too. */
export function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const page = new URL(
    localePath(resolveLocale(searchParams.get("lang")), "/unsubscribe"),
    appUrl(),
  );
  page.searchParams.set("token", searchParams.get("token") ?? "");

  return NextResponse.redirect(page, { status: 303, headers: NO_STORE });
}
