"use client";

import { type ComponentProps, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";

import MapErrorBoundary from "@/features/map/components/canvas/loading/map-error-boundary";
import MapStill from "@/features/map/components/canvas/still/map-still";
import MapUnavailable from "@/features/map/components/canvas/loading/map-unavailable";
import { useCreditsBannerHold } from "@/features/map/hooks/layout/use-credits-banner-hold";

// MapLibre weighs about 430 KB gzip, so it loads only on this page, named in its HTML to start at once.
const StoreMap = dynamic(
  () => import("@/features/map/components/canvas/store-map"),
  {
    // The still picture below shows until the map has drawn itself.
    loading: () => null,
  },
);

type IStoreMapLoaderProps = Omit<
  ComponentProps<typeof StoreMap>,
  "isDrawn" | "onDrawn"
>;

// Markers and the store card follow the live map, which may already be somewhere else than the picture.
const HIDDEN_UNTIL_DRAWN =
  "[&_.maplibregl-canvas]:opacity-0 [&_.maplibregl-marker]:invisible [&_.maplibregl-popup]:invisible";

export default function StoreMapLoader(props: IStoreMapLoaderProps) {
  const t = useTranslations("map.unavailable");

  const [isDrawn, setIsDrawn] = useState(false);

  useCreditsBannerHold();

  function renderFallback(isCodeMissing: boolean) {
    if (!isCodeMissing) return <MapUnavailable message={t("browser")} />;

    return (
      <MapUnavailable
        message={t("style")}
        action={{
          label: t("reload"),
          onClick: () => window.location.reload(),
        }}
      />
    );
  }

  return (
    <MapErrorBoundary renderFallback={renderFallback}>
      <div className="relative h-full">
        <MapStill view={props.initialView} />

        <div
          className={`absolute inset-0 [&_.maplibregl-canvas]:transition-opacity [&_.maplibregl-canvas]:duration-150 motion-reduce:[&_.maplibregl-canvas]:transition-none ${isDrawn ? "" : HIDDEN_UNTIL_DRAWN}`}
        >
          <StoreMap
            {...props}
            isDrawn={isDrawn}
            onDrawn={() => setIsDrawn(true)}
          />
        </div>
      </div>
    </MapErrorBoundary>
  );
}
