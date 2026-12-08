import { countQueuedCardPhotos } from "@/lib/offline/card-photos/card-photo-outbox";
import {
  getQueuedChanges,
  refreshQueuedChanges,
} from "@/lib/offline/queue/queue-state";

/** Everything sign-out would delete: queued changes, refused ones included, and waiting card photos. */
export async function countUnsentChanges(): Promise<number> {
  const photos = await countQueuedCardPhotos();
  // Read from disk last, so a queue not loaded yet or filled by another tab meanwhile is not taken for empty.
  await refreshQueuedChanges();

  return getQueuedChanges().length + photos;
}
