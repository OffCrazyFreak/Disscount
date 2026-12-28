import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { getPendingSignOut } from "@/utils/browser/storage/auth";
import { queryRootsOf } from "../cache/area-query-keys";
import { reconcileSavedItem } from "../cache/queue-cache";
import type { ISkippedItemFields } from "./skipped-item-fields";
import type { QueryClient } from "@tanstack/react-query";

import { discardQueuedChange } from "@/lib/offline/queue/discard-change";
import { noteRefusalsTold } from "@/lib/offline/queue/sending/refusal-count";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { getQueuedChanges } from "@/lib/offline/queue/queue-state";

export interface IRefusedChange {
  entry: IQueuedChange;
  /** Missing after a reload, or when another tab got the refusal. */
  error: unknown;
  skipped?: { itemName: string; fields: ISkippedItemFields["fields"] };
}

type OnRefused = (refused: IRefusedChange[]) => void;

let onRefused: OnRefused | undefined;

const pendingNotices: IRefusedChange[] = [];

function stillHere(identity: string) {
  return (
    getCacheIdentity() === identity && getPendingSignOut()?.userId !== identity
  );
}

function deliver(handler: OnRefused, notice: IRefusedChange) {
  noteRefusalsTold(1);
  handler([notice]);
}

export async function reportSkippedFields(
  client: QueryClient,
  entry: IQueuedChange,
  skipped: ISkippedItemFields | undefined,
) {
  if (!skipped || !stillHere(entry.identity)) return;
  await Promise.all(
    queryRootsOf("lists").map((queryKey) => client.cancelQueries({ queryKey })),
  );
  if (!stillHere(entry.identity)) return;
  reconcileSavedItem(client, entry, skipped.saved);
  const notice = {
    entry,
    skipped: { itemName: skipped.saved.name, fields: skipped.fields },
    error: undefined,
  };
  if (onRefused) deliver(onRefused, notice);
  else pendingNotices.push(notice);
}

export function setOnRefused(handler: OnRefused | undefined) {
  onRefused = handler;
  if (!handler) return;
  for (const notice of pendingNotices.splice(0)) {
    if (stillHere(notice.entry.identity)) deliver(handler, notice);
  }
}

/** A refused change is told once and dropped, except one a form is waiting on, which the form handles. */
export async function dropRefused(
  queryClient: QueryClient,
  errors: ReadonlyMap<string, unknown>,
  awaited: ReadonlySet<string>,
) {
  // Before the handler is bound nothing could be said, so the change waits for the next send.
  if (!onRefused) return;

  const changes = getQueuedChanges();
  const held = changes.filter((entry) => awaited.has(entry.id));
  const refused = changes
    .filter((entry) => entry.status === "failed" && !awaited.has(entry.id))
    // Dropping it could take along a later change a form still waits to hear about.
    .filter(
      (entry) =>
        !held.some((o) => o.lane === entry.lane && o.order > entry.order),
    )
    .map((entry) => ({ entry, error: errors.get(entry.id) }));
  if (refused.length === 0) return;

  // Told before discarding, while the cache still knows what the change was about.
  noteRefusalsTold(refused.length);
  onRefused(refused);
  for (const { entry } of refused) {
    await discardQueuedChange(queryClient, entry);
  }
}
