import type { RefObject } from "react";
import {
  AttributionControl,
  type MapRef,
  NavigationControl,
} from "react-map-gl/maplibre";

import MapPanControls from "@/features/map/components/canvas/map-pan-controls";
import { useMapAttribution } from "@/features/map/hooks/canvas/use-map-attribution";

export interface IMapControlsProps {
  mapRef: RefObject<MapRef | null>;
}

/** Zoom, credits and pan arrows, which sit on the map's bottom line. */
export default function MapControls({ mapRef }: IMapControlsProps) {
  const attribution = useMapAttribution();

  return (
    <>
      <NavigationControl position="bottom-right" />
      {/* The control reads its credits only when it is made, so a new date makes a new one. */}
      <AttributionControl
        key={attribution.join("|")}
        position="bottom-left"
        compact
        customAttribution={attribution}
      />
      <MapPanControls mapRef={mapRef} />
    </>
  );
}
