import { z } from "zod";

import type { IWeeklyEmail } from "./claim-next.js";

/** The web app answers only on our own network and with the shared secret (docs/EMAIL.md). */
const ADDRESS = "http://frontend:3000/api/internal/weekly-email";

// Longer than the ten seconds a connection may take, the five of the last check and the ten the web app gives Resend.
const TIMEOUT_MS = 30_000;

// Nobody was reached, so nothing can have been sent; a stopped container has no name in Docker's DNS.
const NEVER_ARRIVED = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
]);

const answerSchema = z.object({
  outcome: z.enum(["sent", "skipped", "later", "full", "failed", "refused"]),
});

/**
 * sent and skipped: done for this week. later: this person cannot get one now. full: no more emails today.
 * failed: the web app could not make this one. refused: a setting of ours is wrong. unreachable: the web app is down. unclear: it may have gone out.
 */
export type HandOverOutcome =
  z.infer<typeof answerSchema>["outcome"] | "unreachable" | "unclear";

export type HandOver = (email: IWeeklyEmail) => Promise<HandOverOutcome>;

function outcomeOf(error: unknown): HandOverOutcome {
  const cause = error instanceof Error ? error.cause : undefined;
  const code = cause instanceof Error && "code" in cause ? cause.code : null;

  return NEVER_ARRIVED.has(String(code)) ? "unreachable" : "unclear";
}

export function handOverWith(
  secret: string,
  address: string = ADDRESS,
): HandOver {
  return async function handOver(email) {
    try {
      const response = await fetch(address, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(email),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.status >= 400 && response.status < 500) return "refused";

      return answerSchema.parse(await response.json()).outcome;
    } catch (error) {
      return outcomeOf(error);
    }
  };
}
