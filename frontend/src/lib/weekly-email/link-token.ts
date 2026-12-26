import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { serverEnv } from "@/lib/server-env";

// Leaves room for a second secret beside this one, so changing it need not break the links in old emails.
const VERSION = "v1";
const UNDO_VALID_MS = 30 * 60 * 1000;

const userIdSchema = z.uuid();
const expirySchema = z.coerce.number().int().positive();

function sign(content: string): string {
  const secret = serverEnv.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not set");

  return createHmac("sha256", secret).update(content).digest("base64url");
}

/** The purpose is signed too, so a link that turns the email off can never pass as one that turns it on. */
function seal(purpose: "off" | "on", parts: string[]): string {
  const content = [VERSION, ...parts].join(".");

  return `${content}.${sign(`${purpose}.${content}`)}`;
}

function isSame(given: string, expected: string): boolean {
  const givenBytes = Buffer.from(given);
  const expectedBytes = Buffer.from(expected);

  return (
    givenBytes.length === expectedBytes.length &&
    timingSafeEqual(givenBytes, expectedBytes)
  );
}

/** For the link in an email. Without an end, because people unsubscribe from old emails too. */
export function signOffToken(userId: string): string {
  return seal("off", [userId]);
}

export function readOffToken(token: string): string | null {
  const [, userId] = token.split(".");
  if (!userIdSchema.safeParse(userId).success) return null;

  return isSame(token, signOffToken(userId)) ? userId : null;
}

/** For taking back an unsubscribe just made; an old or forwarded email never holds one. */
export function signUndoToken(userId: string, now = Date.now()): string {
  return seal("on", [userId, String(now + UNDO_VALID_MS)]);
}

export function readUndoToken(token: string, now = Date.now()): string | null {
  const [, userId, expiry] = token.split(".");
  const expiresAt = expirySchema.safeParse(expiry);
  if (!userIdSchema.safeParse(userId).success || !expiresAt.success) {
    return null;
  }
  if (!isSame(token, seal("on", [userId, expiry]))) return null;

  return expiresAt.data > now ? userId : null;
}
