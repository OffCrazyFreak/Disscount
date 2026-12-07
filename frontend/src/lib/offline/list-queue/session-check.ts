import { authClient } from "@/lib/auth/client";

export type SessionCheck = "same" | "other" | "unreachable";

export type CheckSession = (identity: string) => Promise<SessionCheck>;

// A hair over the session lookup's own 5 s, for browsers without AbortSignal.any where that one never fires.
const CHECK_TIMEOUT_MS = 6_000;

async function lookUp(identity: string): Promise<SessionCheck> {
  try {
    const { data, error } = await authClient.getSession();
    if (error) return "unreachable";
    return data?.user?.id === identity ? "same" : "other";
  } catch {
    return "unreachable";
  }
}

/** With no session the proxy sends a guest, whose write to a private list answers 404, a refusal to the queue. */
export function checkSessionFor(identity: string): Promise<SessionCheck> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<SessionCheck>((resolve) => {
    timer = setTimeout(() => resolve("unreachable"), CHECK_TIMEOUT_MS);
  });

  return Promise.race([lookUp(identity), timeout]).finally(() =>
    clearTimeout(timer),
  );
}
