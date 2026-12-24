import { Resend } from "resend";

import {
  JSON_BODY_LIMIT,
  readBodyWithin,
  TOO_LARGE,
} from "@/lib/backend-proxy/request/request-body";
import { withPrivateRequest } from "@/lib/sentry/with-private-request";
import { serverEnv } from "@/lib/server-env";
import { stopMailTo } from "@/lib/weekly-email/stop-mail-to";

async function readEvent(request: Request, webhookSecret: string) {
  const body = await readBodyWithin(request, JSON_BODY_LIMIT, request.signal);
  if (body === TOO_LARGE) return null;

  try {
    return new Resend(serverEnv.RESEND_API_KEY).webhooks.verify({
      payload: new TextDecoder().decode(body),
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
      webhookSecret,
    });
  } catch {
    return null;
  }
}

/** Resend tells which addresses it no longer sends to, after a bounce or a spam report (docs/EMAIL.md). */
export async function POST(request: Request) {
  const webhookSecret = serverEnv.RESEND_WEBHOOK_SECRET;
  if (!webhookSecret) return new Response(null, { status: 404 });

  const event = await readEvent(request, webhookSecret);
  if (!event) return new Response(null, { status: 401 });

  if (event.type === "suppression.added") {
    try {
      await stopMailTo(event.data.email, event.data.origin);
    } catch (error) {
      withPrivateRequest((scope) =>
        scope.setTag("flow", "resend-webhook").captureException(error),
      );

      // Resend asks again later.
      return new Response(null, { status: 500 });
    }
  }

  return new Response(null, { status: 204 });
}
