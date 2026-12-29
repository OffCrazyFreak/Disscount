"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import {
  isStoreOptimizeMode,
  type StoreOptimizeMode,
} from "@/features/shopping-lists/utils/shopping-list-utils";
import { useUser } from "@/context/user-context";
import { isFailure, useDistanceSort } from "@/hooks/geo/use-distance-sort";
import {
  getStoreOptimizeMode,
  setStoreOptimizeMode,
} from "@/utils/browser/local-storage";
import { isGeolocationGranted } from "@/utils/browser/geolocation-permission";

/** Nearby stores open from existing permission or a saved place, so loading a list never prompts (owner, #277). */
export function useStoreOptimizeMode() {
  const [saved] = useState(() => {
    const stored = getStoreOptimizeMode();

    return isStoreOptimizeMode(stored) ? stored : "products";
  });
  // No per-store prices here, so each chain's nearest store of any kind.
  const distance = useDistanceSort<StoreOptimizeMode>(
    saved === "distance" ? "products" : saved,
    "products",
  );
  // The pinned places come with the profile, which loads after the page.
  const { isLoading: isUserLoading } = useUser();
  // A pick made while the permission query runs beats the restore.
  const picked = useRef(false);

  const restoreDistance = useEffectEvent((granted: boolean) => {
    if (picked.current) return;
    picked.current = true;
    if (granted) distance.choose("distance");
    else if (distance.hasKnownTown) distance.chooseKnownTown();
  });

  useEffect(() => {
    if (isUserLoading) return;

    let cancelled = false;
    void isGeolocationGranted().then((granted) => {
      if (!cancelled) restoreDistance(granted);
    });

    return () => {
      cancelled = true;
    };
  }, [isUserLoading]);

  // "distance" is saved only once it worked, so a failed pick keeps the earlier choice.
  useEffect(() => {
    if (distance.state === "ready") setStoreOptimizeMode("distance");
    else if (
      isFailure(distance.state) &&
      getStoreOptimizeMode() === "distance"
    ) {
      setStoreOptimizeMode("products");
    }
  }, [distance.state]);

  function choose(mode: StoreOptimizeMode) {
    picked.current = true;
    distance.choose(mode);
    if (mode !== "distance") setStoreOptimizeMode(mode);
  }

  function chooseTown(town: string) {
    picked.current = true;
    distance.chooseTown(town);
  }

  return { ...distance, choose, chooseTown };
}
