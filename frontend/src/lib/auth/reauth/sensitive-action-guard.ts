import "server-only";

import { sql } from "drizzle-orm";
import { APIError, getSessionFromCtx } from "better-auth/api";
import type { GenericEndpointContext } from "better-auth";

import { TARGET_USER, TARGET_SESSION } from "../account/session-target";
import { db } from "@/db";
import { consumeReauthCode } from "@/lib/auth/reauth/reauth-code";
import {
  REAUTH_REQUIRED,
  SENSITIVE_PATHS,
  isFreshSession,
} from "@/lib/auth/reauth/security-policy";

function reauthRequired() {
  return new APIError("FORBIDDEN", {
    code: REAUTH_REQUIRED,
    message: "Confirm it is you first",
  });
}

// A row means the backend data is gone and only the login survived, so finishing that deletion needs no second proof.
async function isErasedAccount(userId: string): Promise<boolean> {
  try {
    const result = await db.execute(
      sql`select 1 from app.erasure_ledger where user_id = ${userId} limit 1`,
    );
    return result.rows.length > 0;
  } catch {
    return false;
  }
}

async function requireProof(ctx: GenericEndpointContext, userId: string) {
  const body: Record<string, unknown> = ctx.body ?? {};

  // better-auth checks a non-empty password itself before deleting; an empty one skips that check.
  if (typeof body.password === "string" && body.password.length > 0) return;

  if (typeof body.code === "string") {
    await consumeReauthCode(
      ctx.context.internalAdapter,
      ctx.context.secret,
      userId,
      body.code,
    );
    return;
  }

  if (await isErasedAccount(userId)) return;

  throw reauthRequired();
}

function sessionTarget(ctx: GenericEndpointContext) {
  const headers = ctx.headers ?? ctx.request?.headers;
  const expectedUser = headers?.get(TARGET_USER);
  const expectedSession = headers?.get(TARGET_SESSION);
  return (ctx.path === "/sign-out" || ctx.path === "/delete-user") &&
    (expectedUser || expectedSession)
    ? { expectedUser, expectedSession }
    : undefined;
}

function checkSessionTarget(
  targeted: NonNullable<ReturnType<typeof sessionTarget>>,
  signedIn: Awaited<ReturnType<typeof getSessionFromCtx>>,
) {
  // Better Auth also returns null on a store outage. A retry can distinguish that from an ended session.
  if (!signedIn) throw new APIError("SERVICE_UNAVAILABLE");
  if (
    signedIn.user.id !== targeted.expectedUser ||
    (targeted.expectedSession &&
      signedIn.session.id !== targeted.expectedSession)
  ) {
    throw new APIError("CONFLICT", {
      code: "SESSION_CHANGED",
      message: "The active session changed",
    });
  }
}

/** In hooks.before, which also wraps in-process auth.api calls, so our own routes cannot skip the rule. */
export async function guardSensitiveAction(ctx: GenericEndpointContext) {
  const requirement = ctx.path ? SENSITIVE_PATHS[ctx.path] : undefined;
  const targeted = sessionTarget(ctx);
  if (!requirement && !targeted) return;

  if (requirement === "blocked") {
    if (ctx.request) throw new APIError("NOT_FOUND");
    return;
  }

  const signedIn = await getSessionFromCtx(ctx);
  if (targeted) checkSessionTarget(targeted, signedIn);
  if (!requirement) return;
  // The endpoint's own session middleware answers the 401.
  if (!signedIn) return;

  if (requirement === "proof") {
    await requireProof(ctx, signedIn.user.id);
    return;
  }

  if (!isFreshSession(signedIn.session.createdAt)) throw reauthRequired();
}
