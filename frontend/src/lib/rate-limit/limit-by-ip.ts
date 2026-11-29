import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { rateLimit } from "@/db/auth-schema";
import { resolveClientIp } from "@/lib/client-ip/client-ip";
import { rateLimitAddress } from "@/lib/rate-limit/rate-limit-address";

export interface IRateLimitRule {
  // At most 15 minutes: better-auth prunes rows older than its longest window, so a longer rule would reset early.
  windowSeconds: number;
  max: number;
}

// better-auth's own fallback when no trusted address is known: one shared bucket.
const NO_TRUSTED_IP = "no-trusted-ip";

/** Atomic in one statement, so concurrent requests cannot all read the last free slot. */
async function countRequest(key: string, windowSeconds: number) {
  const now = Date.now();
  const windowStart = now - windowSeconds * 1000;
  const expired = sql`${rateLimit.lastRequest} <= ${windowStart}`;

  const [row] = await db
    .insert(rateLimit)
    .values({ key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimit.count} + 1 end`,
        lastRequest: sql`case when ${expired} then ${now} else ${rateLimit.lastRequest} end`,
      },
    })
    .returning({ count: rateLimit.count, startedAt: rateLimit.lastRequest });

  return { ...row, now };
}

/**
 * Counts this request against the visitor's address in better-auth's rate_limit table.
 * Answers the seconds to wait when the rule is spent, or null to go on.
 */
export async function limitByIp(
  request: Request,
  bucket: string,
  { windowSeconds, max }: IRateLimitRule,
): Promise<number | null> {
  const ip = resolveClientIp(request.headers);
  // better-auth keys are "<ip>|<path under /api/auth>", so an /api/ bucket never meets one.
  const key = `${ip ? rateLimitAddress(ip) : NO_TRUSTED_IP}|${bucket}`;

  try {
    const { count, startedAt, now } = await countRequest(key, windowSeconds);
    if (count <= max) return null;

    return Math.max(
      1,
      Math.ceil((startedAt + windowSeconds * 1000 - now) / 1000),
    );
  } catch (error) {
    // A limiter outage must not take the page down with it; the other caps still hold.
    console.warn(
      "Rate limit check failed:",
      error instanceof Error ? error.name : typeof error,
    );
    return null;
  }
}
