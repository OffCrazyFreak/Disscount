"use client";

import { useSyncExternalStore } from "react";

import {
  getNoRefusedPhotos,
  getRefusedPhotos,
  subscribeToRefusedPhotos,
} from "@/lib/offline/card-photos/refused-photos-state";

export function useRefusedPhotos() {
  return useSyncExternalStore(
    subscribeToRefusedPhotos,
    getRefusedPhotos,
    getNoRefusedPhotos,
  );
}
