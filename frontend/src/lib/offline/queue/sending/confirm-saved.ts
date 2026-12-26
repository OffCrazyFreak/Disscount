import type { QueryClient } from "@tanstack/react-query";

import { discardQueuedChange } from "@/lib/offline/queue/discard-change";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { sendNow } from "@/lib/offline/queue/sending/queue-sender";

/** For a form: a change the server refuses at once is taken back and thrown, so the form reopens with the error. */
export async function confirmSaved(
  queryClient: QueryClient,
  entries: IQueuedChange[],
): Promise<"sent" | "waiting"> {
  let result: "sent" | "waiting" = "sent";

  for (const entry of entries) {
    const outcome = await sendNow(entry.id);
    if (outcome.kind === "waiting") result = "waiting";
    if (outcome.kind !== "refused") continue;

    await discardQueuedChange(queryClient, entry);
    throw outcome.error;
  }
  return result;
}
