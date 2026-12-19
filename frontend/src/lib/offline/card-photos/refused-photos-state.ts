import type { CardPhotoSlot } from "@/constants/card-codes";

export interface IRefusedPhoto {
  key: string;
  cardId: string;
  slot: CardPhotoSlot;
  op: "put" | "delete";
  nonce: string;
}

const NONE: readonly IRefusedPhoto[] = [];
let refused: readonly IRefusedPhoto[] = NONE;
const listeners = new Set<() => void>();

/** The same array until it changes, as useSyncExternalStore requires. */
export function getRefusedPhotos(): readonly IRefusedPhoto[] {
  return refused;
}

export function getNoRefusedPhotos(): readonly IRefusedPhoto[] {
  return NONE;
}

export function subscribeToRefusedPhotos(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishRefusedPhotos(next: IRefusedPhoto[]) {
  refused = next.length === 0 ? NONE : next;
  for (const listener of listeners) listener();
}
