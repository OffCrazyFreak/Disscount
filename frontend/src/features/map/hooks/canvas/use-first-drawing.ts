import { RefObject, useEffect, useEffectEvent } from "react";
import type { MapRef } from "react-map-gl/maplibre";

// A map square that never arrives must not hide the squares that did.
const LONGEST_WAIT_MS = 5000;

interface IUseFirstDrawingOptions {
  mapRef: RefObject<MapRef | null>;
  mapReady: boolean;
  onDrawn: () => void;
}

/** Tells once the map has drawn its first view; call it after the camera hook, whose first jump must come before. */
export function useFirstDrawing({
  mapRef,
  mapReady,
  onDrawn,
}: IUseFirstDrawingOptions) {
  const tell = useEffectEvent(onDrawn);

  useEffect(() => {
    const timer = window.setTimeout(() => tell(), LONGEST_WAIT_MS);

    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!mapReady || !map) return;

    const { unsubscribe } = map.on("idle", () => {
      unsubscribe();
      tell();
    });
    // With nothing left to draw the map would not report another idle.
    map.triggerRepaint();

    return () => unsubscribe();
  }, [mapRef, mapReady]);
}
