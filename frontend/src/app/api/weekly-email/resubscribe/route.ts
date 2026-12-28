import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { z } from "zod";

import { LOCALES } from "@/i18n/locales";
import { parseAccountBody } from "@/lib/auth/account/parse-account-body";
import { refuseCrossSite } from "@/lib/auth/account/refuse-cross-site";
import { serverEnv } from "@/lib/server-env";
import { readUndoToken } from "@/lib/weekly-email/link-token";
import { switchWeeklyEmail } from "@/lib/weekly-email/switch-by-link";

const bodySchema = z.object({
  token: z.string().max(300),
  locale: z.enum(LOCALES),
});

/** Takes back an unsubscribe made on the same page within half an hour. */
export async function POST(request: Request) {
  const crossSite = refuseCrossSite(request);
  if (crossSite) return crossSite;
  if (!serverEnv.UNSUBSCRIBE_SECRET) {
    return NextResponse.json({ error: "off" }, { status: 503 });
  }

  const body = await parseAccountBody(request, bodySchema);
  if (body.response) return body.response;

  const userId = readUndoToken(body.data.token);
  if (!userId) {
    return NextResponse.json({ error: "invalid_link" }, { status: 400 });
  }

  try {
    await switchWeeklyEmail(userId, {
      isOn: true,
      reason: "EMAIL_LINK",
      locale: body.data.locale,
    });
  } catch (error) {
    Sentry.captureException(error, { tags: { flow: "resubscribe" } });

    return NextResponse.json({ error: "failed" }, { status: 503 });
  }

  return NextResponse.json({ status: true });
}
