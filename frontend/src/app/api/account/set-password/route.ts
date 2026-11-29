import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { parseAccountBody } from "@/lib/auth/account/parse-account-body";
import { refuseCrossSite } from "@/lib/auth/account/refuse-cross-site";
import {
  PASSWORD_LENGTH_INVALID,
  PASSWORD_LENGTH_MESSAGE,
  passwordSchema,
} from "@/lib/auth/password/password-policy";
import { rejectUnacceptablePassword } from "@/lib/auth/password/password-rejection";
import {
  REAUTH_REQUIRED,
  isFreshSession,
} from "@/lib/auth/reauth/security-policy";
import { recordSecurityEvent } from "@/lib/security-events/record-security-event";

// The password is checked on its own below, so a miss answers with the policy's code.
const bodySchema = z.object({ newPassword: z.unknown() });

export async function POST(request: Request) {
  const crossSite = refuseCrossSite(request);
  if (crossSite) return crossSite;

  const body = await parseAccountBody(request, bodySchema);
  if (body.response) return body.response;

  const parsed = passwordSchema.safeParse(body.data.newPassword);
  if (!parsed.success) {
    return NextResponse.json(
      { error: PASSWORD_LENGTH_INVALID, message: PASSWORD_LENGTH_MESSAGE },
      { status: 400 },
    );
  }

  const requestHeaders = await headers();
  const signedIn = await auth.api.getSession({ headers: requestHeaders });
  if (!signedIn) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  // setPassword has no HTTP path for the auth hook to match, so the rule is applied here.
  if (!isFreshSession(signedIn.session.createdAt)) {
    return NextResponse.json({ error: REAUTH_REQUIRED }, { status: 403 });
  }

  const rejection = await rejectUnacceptablePassword(parsed.data);
  if (rejection) return rejection;

  try {
    // setPassword is a server-only better-auth action; the session is resolved from cookies.
    await auth.api.setPassword({
      body: { newPassword: parsed.data },
      headers: requestHeaders,
    });
  } catch {
    return NextResponse.json({ error: "set_password_failed" }, { status: 500 });
  }

  // Outside the try, so a failed audit write can never turn a set password into an error.
  await recordSecurityEvent("authn_password_set", {
    userId: signedIn.session.userId,
    headers: requestHeaders,
  });

  return NextResponse.json({ status: true });
}
