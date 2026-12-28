import { getPendingSignOut } from "@/utils/browser/storage/auth";
import { authClient } from "@/lib/auth/client";

export type SessionCheck = "same" | "other" | "unreachable";

export type CheckSession = (identity: string) => Promise<SessionCheck>;

// A hair over the session lookup's own 5 s, for browsers without AbortSignal.any where that one never fires.
const CHECK_TIMEOUT_MS = 6_000;

async function lookUp(
  identity: string,
  signal: AbortSignal,
): Promise<SessionCheck> {
  try {
    if (getPendingSignOut()?.userId === identity) return "other";
    const { data, error } = await authClient.getSession({
      fetchOptions: { signal },
    });
    if (getPendingSignOut()?.userId === identity) return "other";
    if (error) return "unreachable";
    return data?.user?.id === identity ? "same" : "other";
  } catch {
    return "unreachable";
  }
}

/** With no session the proxy sends a guest, whose write to a private list answers 404, a refusal to the queue. */
export function checkSessionFor(identity: string): Promise<SessionCheck> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<SessionCheck>((resolve) => {
    timer = setTimeout(() => {
      // Aborted too, so stalled lookups never pile up across retries.
      controller.abort();
      resolve("unreachable");
    }, CHECK_TIMEOUT_MS);
  });

  return Promise.race([lookUp(identity, controller.signal), timeout]).finally(
    () => clearTimeout(timer),
  );
}
