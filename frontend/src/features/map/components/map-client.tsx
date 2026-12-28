"use client";

import { ReactNode, useState } from "react";

import StoreHoursProvider from "@/components/custom/store-hours/store-hours-context";
import MapLayout from "@/features/map/components/map-layout";
import StoreMapLoader from "@/features/map/components/canvas/loading/store-map-loader";
import { useMapViewModel } from "@/features/map/hooks/use-map-view-model";

import { useOnceInBrowser } from "@/features/map/hooks/canvas/use-once-in-browser";
import { ipLocationOfThisVisit } from "@/features/map/utils/view/ip-location";
import {
  IMapCover,
  IViewArea,
  NO_COVER,
} from "@/features/map/utils/view/view-area";

export default function MapClient() {
  // Never in the HTML, because Cloudflare hands the same page to every visitor.
  const ipLocation = useOnceInBrowser(ipLocationOfThisVisit, null);
  const model = useMapViewModel(ipLocation);
  const [viewArea, setViewArea] = useState<IViewArea | null>(null);
  const [cover, setCover] = useState<IMapCover>(NO_COVER);

  function renderMap(overlay: ReactNode, onSelect: (key: string) => void) {
    return (
      <StoreMapLoader
        stores={model.mappable}
        selected={model.selected}
        onSelect={onSelect}
        userLocation={
          model.geolocation.position ??
          (model.geolocation.guess && {
            ...model.geolocation.guess,
            approximate: true,
          })
        }
        centerRequest={model.geolocation.centerRequest}
        initialView={model.initialView}
        cover={cover}
        onViewChange={setViewArea}
      >
        {overlay}
      </StoreMapLoader>
    );
  }

  return (
    <StoreHoursProvider
      hours={model.hours}
      onRetry={model.hasHoursFailed ? () => void model.retryHours() : undefined}
    >
      <MapLayout
        model={model}
        viewArea={viewArea}
        renderMap={renderMap}
        onCoverChange={setCover}
      />
    </StoreHoursProvider>
  );
}
