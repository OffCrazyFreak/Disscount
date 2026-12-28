import { createHash, timingSafeEqual } from "node:crypto";

import { NextResponse } from "next/server";

import { ResendProvider } from "@/lib/email/resend-provider";
import { withPrivateRequest } from "@/lib/sentry/with-private-request";
import { serverEnv } from "@/lib/server-env";
import { weeklyEmailSchema } from "@/lib/weekly-email/sending/request-schema";
import { sendWeeklyEmail } from "@/lib/weekly-email/sending/send-weekly-email";

// Resend answers a malformed key or sender as it does a bad address, which would cost each person their week.
const RESEND_KEY = /^re_\w+$/;
const SENDER = /^[^<>"]+ <[^\s@<>]+@[^\s@<>]+>$/;

function digest(text: string) {
  return createHash("sha256").update(text).digest();
}

/** Everything from the internet passes Cloudflare, which adds its header; the worker calls on our own network. */
function isFromWorker(request: Request, secret: string): boolean {
  if (request.headers.has("cf-connecting-ip")) return false;

  return timingSafeEqual(
    digest(request.headers.get("authorization") ?? ""),
    digest(`Bearer ${secret}`),
  );
}

/** Sends one person's weekly email for the price worker, which knows the news and never the address (docs/EMAIL.md). */
export async function POST(request: Request) {
  const { INTERNAL_API_SECRET, RESEND_NEWS_API_KEY, NEWS_EMAIL_FROM } =
    serverEnv;
  if (!INTERNAL_API_SECRET || !isFromWorker(request, INTERNAL_API_SECRET)) {
    return new Response(null, { status: 404 });
  }
  // Without the key Resend's library would quietly take the account mail's, and without the secret no link works.
  if (
    !RESEND_NEWS_API_KEY ||
    !RESEND_KEY.test(RESEND_NEWS_API_KEY) ||
    !NEWS_EMAIL_FROM ||
    !SENDER.test(NEWS_EMAIL_FROM) ||
    !serverEnv.UNSUBSCRIBE_SECRET
  ) {
    return NextResponse.json({ outcome: "refused" });
  }

  try {
    const outcome = await sendWeeklyEmail(
      weeklyEmailSchema.parse(await request.json()),
      new ResendProvider(RESEND_NEWS_API_KEY, NEWS_EMAIL_FROM),
    );

    // The worker takes this as "may have gone out" and asks again under the same key.
    return outcome
      ? NextResponse.json({ outcome })
      : new Response(null, { status: 502 });
  } catch (error) {
    withPrivateRequest((scope) =>
      scope.setTag("flow", "weekly-email").captureException(error),
    );

    // The provider never throws, so nothing was sent; others go on, as one unreadable row must not stop them all.
    return NextResponse.json({ outcome: "failed" });
  }
}
