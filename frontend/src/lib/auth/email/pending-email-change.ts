import "server-only";

import * as Sentry from "@sentry/nextjs";
import { and, eq, inArray, like, ne, or } from "drizzle-orm";
import type { GenericEndpointContext } from "better-auth";

import { db } from "@/db";
import { session, verification } from "@/db/auth-schema";
import {
  changeEmailPrefix,
  isEmailChangeLive,
} from "@/lib/auth/email/email-link-marker";
import {
  readVerificationToken,
  type IVerificationTokenClaims,
} from "@/lib/auth/email/verification-token";

type Client = Pick<typeof db, "delete">;

/** What the opened email-change link says, or null for any other request; better-auth checks the signature itself. */
export function openedEmailChange(
  ctx: GenericEndpointContext | null | undefined,
): IVerificationTokenClaims | null {
  const token: unknown = ctx?.query?.token;
  if (ctx?.path !== "/verify-email" || typeof token !== "string") return null;

  try {
    const claims = readVerificationToken(token);
    return claims.updateTo && claims.userId ? claims : null;
  } catch {
    return null;
  }
}

/** The link is stateless, so its marker row decides; without one it goes on as a token better-auth calls invalid. */
export async function cancelledEmailChange(ctx: GenericEndpointContext) {
  const claims = openedEmailChange(ctx);
  if (!claims || (await isEmailChangeLive(claims))) return undefined;

  return { context: { query: { ...ctx.query, token: "cancelled" } } };
}

export async function cancelEmailChanges(client: Client, userId: string) {
  await client
    .delete(verification)
    .where(like(verification.identifier, `${changeEmailPrefix(userId)}%`));
}

/** Every way to set a password by mail that was sent before now, the breached password link included. */
export async function cancelResetLinks(client: Client, userId: string) {
  await client
    .delete(verification)
    .where(
      or(
        inArray(verification.identifier, [
          `reset-email:${userId}`,
          `breach-recovery:${userId}`,
        ]),
        and(
          like(verification.identifier, "reset-password:%"),
          eq(verification.value, userId),
        ),
      ),
    );
}

/** After a confirmed change: whoever reads the old inbox, or sits on another device, must sign in again. */
export async function endOldEmailAccess(
  userId: string,
  currentSessionId: string | undefined,
) {
  try {
    await db.transaction(async (tx) => {
      await cancelEmailChanges(tx, userId);
      await cancelResetLinks(tx, userId);
      await tx
        .delete(session)
        .where(
          and(
            eq(session.userId, userId),
            currentSessionId ? ne(session.id, currentSessionId) : undefined,
          ),
        );
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : typeof error;
    console.error("Failed to end the old email's access:", reason);
    Sentry.captureMessage(
      `Ending the old email's access failed: ${reason}`,
      "error",
    );
  }
}
