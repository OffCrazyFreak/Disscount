import "server-only";

import { and, eq, gt, sql } from "drizzle-orm";

import { db } from "@/db";
import { verification } from "@/db/auth-schema";
import {
  REAUTH_CODE_RESEND_SECONDS,
  RESET_TOKEN_TTL_SECONDS,
} from "@/constants/auth/auth";
import { inboxKey } from "@/lib/email/recipient-send-cap";
import {
  readVerificationToken,
  type IVerificationTokenClaims,
} from "@/lib/auth/email/verification-token";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Returns null to skip the send, otherwise a release to call if the send fails, so the next request retries.
async function claimMarker(
  identifier: string,
  value: string,
  expiresAt: Date,
  isStillUsable: (tx: Transaction, markedValue: string) => Promise<boolean>,
) {
  const markerId = await db.transaction(async (tx) => {
    // Serialises overlapping requests for one user, so exactly one of them sends.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${identifier}))`,
    );

    const [marker] = await tx
      .select({ value: verification.value })
      .from(verification)
      .where(
        and(
          eq(verification.identifier, identifier),
          gt(verification.expiresAt, new Date()),
        ),
      )
      .limit(1);
    if (marker && (await isStillUsable(tx, marker.value))) return null;

    await tx
      .delete(verification)
      .where(eq(verification.identifier, identifier));
    const [created] = await tx
      .insert(verification)
      .values({ identifier, value, expiresAt })
      .returning({ id: verification.id });
    return created.id;
  });

  if (!markerId) return null;

  return async () => {
    await db.delete(verification).where(eq(verification.id, markerId));
  };
}

// Using the link deletes the row; assumes plain verification.storeIdentifier for `reset-password:<token>`.
export function claimResetEmail(userId: string, token: string) {
  return claimMarker(
    `reset-email:${userId}`,
    token,
    new Date(Date.now() + RESET_TOKEN_TTL_SECONDS * 1000),
    async (tx, markedToken) => {
      const live = await tx
        .select({ id: verification.id })
        .from(verification)
        .where(
          and(
            eq(verification.identifier, `reset-password:${markedToken}`),
            gt(verification.expiresAt, new Date()),
          ),
        )
        .limit(1);
      return live.length > 0;
    },
  );
}

const CHANGE_EMAIL_CONFIRMATION = "change-email-confirmation";

/** Every marker of a user's email changes starts with this, so one delete cancels them all. */
export function changeEmailPrefix(userId: string) {
  return `change-email:${userId}:`;
}

// The confirmation goes to the current address and the verification to the new one, each with a link of its own.
function changeEmailMarker({
  userId = "",
  updateTo = "",
  requestType,
}: IVerificationTokenClaims) {
  const step = requestType === CHANGE_EMAIL_CONFIRMATION ? "confirm:" : "";
  return `${changeEmailPrefix(userId)}${step}${inboxKey(updateTo)}`;
}

/** Call before mailing the confirmation, whose link works only while this row stands. */
export async function markEmailChangeRequested(token: string) {
  const claims = readVerificationToken(token);

  await db.insert(verification).values({
    identifier: changeEmailMarker(claims),
    value: claims.email,
    expiresAt: new Date(claims.exp * 1000),
  });
}

/** False once a password reset or another email change has cancelled the link, or it ran out. */
export async function isEmailChangeLive(
  claims: IVerificationTokenClaims,
): Promise<boolean> {
  const live = await db
    .select({ id: verification.id })
    .from(verification)
    .where(
      and(
        eq(verification.identifier, changeEmailMarker(claims)),
        eq(verification.value, claims.email),
        // The link's own expiry, so asking again after a cancellation does not revive an older link.
        eq(verification.expiresAt, new Date(claims.exp * 1000)),
        gt(verification.expiresAt, new Date()),
      ),
    )
    .limit(1);

  return live.length > 0;
}

// Stateless JWTs, so the marker holds purpose and expiry; per inbox, as change-email mails on reload.
export async function claimVerificationEmail(userId: string, token: string) {
  const claims = readVerificationToken(token);
  const { email: value, exp } = claims;
  const identifier = claims.updateTo
    ? changeEmailMarker({ ...claims, userId })
    : `verification-email:${userId}`;

  return claimMarker(
    identifier,
    value,
    new Date(exp * 1000),
    async (_tx, markedValue) => markedValue === value,
  );
}

/** Held only while a code is being mailed, so an overlapping request cannot replace the code just sent. */
export function claimReauthCodeSend(userId: string) {
  return claimMarker(
    `reauth-code-send:${userId}`,
    userId,
    new Date(Date.now() + REAUTH_CODE_RESEND_SECONDS * 1000),
    async () => true,
  );
}

const SIGN_UP_NOTICE_INTERVAL_SECONDS = 60 * 60;

// Nobody asked for this mail, so any unexpired marker blocks the next one; it must not outlive a link the mail held.
export function claimSignUpNotice(
  userId: string,
  noticeId: string,
  hasResetLink: boolean,
) {
  const blockedForSeconds = hasResetLink
    ? RESET_TOKEN_TTL_SECONDS
    : SIGN_UP_NOTICE_INTERVAL_SECONDS;

  return claimMarker(
    `sign-up-notice:${userId}`,
    noticeId,
    new Date(Date.now() + blockedForSeconds * 1000),
    async () => true,
  );
}
