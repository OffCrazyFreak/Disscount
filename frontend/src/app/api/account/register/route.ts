import { NextResponse } from "next/server";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { parseAccountBody } from "@/lib/auth/account/parse-account-body";
import { refuseCrossSite } from "@/lib/auth/account/refuse-cross-site";
import { passwordSchema } from "@/lib/auth/password/password-policy";
import { rejectUnacceptablePassword } from "@/lib/auth/password/password-rejection";
import { limitByIp } from "@/lib/rate-limit/limit-by-ip";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n/locales";
import { localePath } from "@/i18n/locale-path";

const registerSchema = z.object({
  email: z.email(),
  password: passwordSchema,
  // The page language at signup becomes the account language, which picks the language of the verification email.
  locale: z.enum(LOCALES).catch(DEFAULT_LOCALE),
});

// better-auth's limiter never sees this in-process sign-up; ten tries leave room for typos and a shared home address.
const REGISTER_RATE_LIMIT = { windowSeconds: 15 * 60, max: 10 };

// Always responds identically so existence never leaks: better-auth mails the owner of a registered address instead.
export async function POST(request: Request) {
  const crossSite = refuseCrossSite(request);
  if (crossSite) return crossSite;

  const retryAfter = await limitByIp(
    request,
    "/api/account/register",
    REGISTER_RATE_LIMIT,
  );
  if (retryAfter !== null) {
    return NextResponse.json(
      { error: "too_many_requests" },
      { status: 429, headers: { "Retry-After": String(retryAfter) } },
    );
  }

  const parsed = await parseAccountBody(request, registerSchema);
  if (parsed.response) return parsed.response;

  // Before sign-up, so the verdict cannot reveal whether the address is registered.
  const rejection = await rejectUnacceptablePassword(parsed.data.password);
  if (rejection) return rejection;

  const email = parsed.data.email.toLowerCase();
  const { locale } = parsed.data;

  try {
    await auth.api.signUpEmail({
      body: {
        email,
        password: parsed.data.password,
        name: email.split("@")[0],
        locale,
        // Better Auth signs them in en route to this success modal.
        callbackURL: localePath(locale, "/?modal=email-verified"),
      },
    });
  } catch (error) {
    // Swallowed for anti-enumeration; the raw error could carry email or password.
    console.error(
      "Registration handler failed:",
      error instanceof Error ? error.name : typeof error,
    );
  }

  return NextResponse.json({ status: true });
}
