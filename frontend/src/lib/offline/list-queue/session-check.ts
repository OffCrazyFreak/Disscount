import { authClient } from "@/lib/auth/client";

export type SessionCheck = "same" | "other" | "unreachable";

export type CheckSession = (identity: string) => Promise<SessionCheck>;

/** With no session the proxy sends a guest, whose write to a private list answers 404, a refusal to the queue. */
export async function checkSessionFor(identity: string): Promise<SessionCheck> {
  try {
    // A signal opts into the client's session lookup timeout.
    const { data, error } = await authClient.getSession({
      fetchOptions: { signal: new AbortController().signal },
    });
    if (error) return "unreachable";
    return data?.user?.id === identity ? "same" : "other";
  } catch {
    return "unreachable";
  }
}
