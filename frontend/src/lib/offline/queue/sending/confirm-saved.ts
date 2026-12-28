import type { QueryClient } from "@tanstack/react-query";

import {
  discardQueuedChange,
  rollbackLocalChange,
} from "@/lib/offline/queue/discard-change";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import {
  holdForForm,
  sendNow,
  sendQueuedChanges,
} from "@/lib/offline/queue/sending/queue-sender";

/** For a form: a change the server refuses at once is taken back and thrown, so the form reopens with the error. */
export async function confirmSaved(
  queryClient: QueryClient,
  entries: IQueuedChange[],
): Promise<"sent" | "waiting"> {
  let result: "sent" | "waiting" = "sent";
  // All at once, or a later one is told and dropped while this still waits on an earlier one.
  const release = holdForForm(entries.map(({ id }) => id));

  try {
    for (const entry of entries) {
      const outcome = await sendNow(entry.id, entry.identity);
      if (outcome.kind === "waiting") result = "waiting";
      if (outcome.kind !== "refused") continue;

      if (outcome.discarded) rollbackLocalChange(queryClient, entry);
      else await discardQueuedChange(queryClient, entry);
      throw outcome.error;
    }
  } catch (error) {
    release();
    // Any other refused change of this form is now told like the rest.
    void sendQueuedChanges();
    throw error;
  }

  release();
  return result;
}
