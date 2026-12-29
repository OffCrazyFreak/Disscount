"use client";

import { useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import MapUnavailable from "@/features/map/components/canvas/loading/map-unavailable";
import StoreMapView, {
  IStoreMapViewProps,
} from "@/features/map/components/canvas/store-map-view";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";
import { loadMapStyle } from "@/features/map/utils/canvas/map-style";
import { useOnceInBrowser } from "@/features/map/hooks/canvas/use-once-in-browser";
import {
  canUseWebGL2,
  isGpuError,
} from "@/features/map/utils/canvas/webgl-support";

// The bundler only emits the worker file when it sees this URL; without it the map never loads a tile.
maplibregl.setWorkerUrl(
  new URL(
    "maplibre-gl/dist/maplibre-gl-worker.mjs",
    import.meta.url,
  ).toString(),
);

// Starts the workers now, because the map itself waits for its style first.
if (typeof window !== "undefined") maplibregl.prewarm();

type IStoreMapProps = Omit<
  IStoreMapViewProps,
  "mapStyle" | "onContextLost" | "onMapError"
>;

export default function StoreMap(props: IStoreMapProps) {
  const t = useTranslations("map.unavailable");
  const retryLabel = useTranslations("map.load")("retry");
  // Checked before mounting, because react-map-gl swallows the constructor error from any boundary.
  const isSupported = useOnceInBrowser(canUseWebGL2, true);
  const [reported, setReported] = useState<"noGpu" | "contextLost" | null>(
    null,
  );
  const failure = isSupported ? reported : "noGpu";

  const style = useQuery({
    queryKey: ["map-style"],
    queryFn: ({ signal }) => loadMapStyle(signal),
    staleTime: Infinity,
    // Offline the service worker answers from its map cache, so the fetch must run instead of pausing.
    networkMode: "offlineFirst",
  });

  if (failure) {
    return (
      <MapUnavailable
        message={t(failure)}
        action={{
          label: t("reload"),
          onClick: () => window.location.reload(),
        }}
      />
    );
  }

  if (hasLoadFailed(style)) {
    return (
      <MapUnavailable
        message={t("style")}
        action={{ label: retryLabel, onClick: () => void style.refetch() }}
      />
    );
  }

  if (!style.data) return null;

  return (
    <StoreMapView
      {...props}
      mapStyle={style.data}
      onContextLost={() => setReported("contextLost")}
      onMapError={(event) => {
        if (isGpuError(event.error)) setReported("noGpu");
        // Passing onError replaces react-map-gl's own logging of tile, style and image errors.
        else console.error(event.error);
      }}
    />
  );
}
