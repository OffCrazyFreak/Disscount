import type { RefObject } from "react";
import {
  AttributionControl,
  type MapRef,
  NavigationControl,
} from "react-map-gl/maplibre";

import MapPanControls from "@/features/map/components/canvas/map-pan-controls";
import { MAP_CUSTOM_ATTRIBUTION } from "@/features/map/utils/canvas/map-attribution";

export interface IMapControlsProps {
  mapRef: RefObject<MapRef | null>;
}

/** Zoom, credits and pan arrows, which sit on the map's bottom line. */
export default function MapControls({ mapRef }: IMapControlsProps) {
  return (
    <>
      <NavigationControl position="bottom-right" />
      <AttributionControl
        position="bottom-left"
        compact
        customAttribution={MAP_CUSTOM_ATTRIBUTION}
      />
      <MapPanControls mapRef={mapRef} />
    </>
  );
}
