"use client";

import { ReactNode, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import {
  Map,
  type ErrorEvent as MapErrorEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import type { StyleSpecification } from "maplibre-gl";

import FavoriteStoreMarkers from "@/features/map/components/canvas/favorite-store-markers";
import MapOverlays, {
  IUserLocation,
} from "@/features/map/components/canvas/map-overlays";
import MapControls from "@/features/map/components/canvas/map-controls";
import MapStoreSource, {
  MAP_MAX_ZOOM,
} from "@/features/map/components/canvas/map-store-source";
import SameSpotPopup from "@/features/map/components/canvas/same-spot-popup";
import { ICenterRequest } from "@/hooks/geo/use-geolocation";
import { useFirstDrawing } from "@/features/map/hooks/canvas/use-first-drawing";
import { useMapCamera } from "@/features/map/hooks/canvas/use-map-camera";
import { useMapClicks } from "@/features/map/hooks/canvas/use-map-clicks";
import { useMapLoad } from "@/features/map/hooks/canvas/use-map-load";
import { useViewReport } from "@/features/map/hooks/canvas/use-view-report";
import { IListedStore } from "@/features/map/hooks/use-visible-stores";
import { ILatLon } from "@/utils/geo/distance";
import {
  toInitialViewState,
  toSelectedPoint,
} from "@/features/map/utils/view/map-view";
import { toStoreCollection } from "@/features/map/utils/canvas/store-geojson";
import { INTERACTIVE_LAYER_IDS } from "@/features/map/utils/canvas/store-layers";
import { IMapCover, IViewArea } from "@/features/map/utils/view/view-area";
import { storeNamesMap } from "@/constants/name-mappings";

const ALL_CHAINS = Object.keys(storeNamesMap);

export interface IStoreMapViewProps {
  stores: IListedStore[];
  selected: IListedStore | null;
  onSelect: (key: string) => void;
  userLocation: IUserLocation | null;
  centerRequest: ICenterRequest | null;
  initialView: (ILatLon & { zoom: number }) | null;
  /** What the phone sheet or nav, or the desktop search panel, hides of the map. */
  cover: IMapCover;
  onViewChange: (area: IViewArea | null) => void;
  mapStyle: StyleSpecification;
  /** False while the still picture covers the map, so nobody taps a pin they cannot see. */
  isDrawn: boolean;
  /** The map has drawn its first view, or the user already moves it. */
  onDrawn: () => void;
  onContextLost: () => void;
  /** Map errors, including WebGL2 refused after the probe passed. */
  onMapError: (event: MapErrorEvent) => void;
  /** Overlays that need the map, such as a popover anchored to a pin. */
  children?: ReactNode;
}

export default function StoreMapView({
  stores,
  selected,
  onSelect,
  userLocation,
  centerRequest,
  initialView,
  cover,
  onViewChange,
  mapStyle,
  isDrawn,
  onDrawn,
  onContextLost,
  onMapError,
  ...mapContent
}: IStoreMapViewProps) {
  const mapRef = useRef<MapRef>(null);
  const { mapReady, iconsReady, handleLoad } = useMapLoad({
    mapRef,
    chains: ALL_CHAINS,
    onContextLost,
  });
  const [cursor, setCursor] = useState<string>("");

  const data = toStoreCollection(stores.map((row) => row.store));

  const selectedPoint = toSelectedPoint(selected);

  const { handleMoveStart } = useMapCamera({
    mapRef,
    mapReady,
    selected,
    cover,
    centerRequest,
    initialView,
  });

  useFirstDrawing({ mapRef, mapReady, onDrawn });

  const { visibleCover, reportView } = useViewReport({
    mapRef,
    mapReady,
    cover,
    onViewChange,
  });

  const clicks = useMapClicks({ mapRef, onSelect, cover: visibleCover });

  return (
    <Map
      ref={mapRef}
      mapLib={maplibregl}
      mapStyle={mapStyle}
      hash="map"
      maxZoom={MAP_MAX_ZOOM}
      initialViewState={toInitialViewState(initialView)}
      style={{ width: "100%", height: "100%" }}
      attributionControl={false}
      interactiveLayerIds={iconsReady && isDrawn ? INTERACTIVE_LAYER_IDS : []}
      cursor={cursor}
      onMouseEnter={() => setCursor("pointer")}
      onMouseLeave={() => setCursor("")}
      onLoad={handleLoad}
      onMoveStart={(event) => {
        if (event.originalEvent) onDrawn();
        handleMoveStart(event);
      }}
      onMoveEnd={reportView}
      onClick={clicks.handleClick}
      onError={onMapError}
    >
      <MapControls mapRef={mapRef} />

      {iconsReady && (
        <MapStoreSource
          chains={ALL_CHAINS}
          data={data}
          onStackClick={clicks.handleStack}
        />
      )}

      <MapOverlays
        ready={iconsReady}
        selected={selected}
        selectedPoint={selectedPoint}
        userLocation={userLocation}
      />

      <FavoriteStoreMarkers stores={stores} />

      <SameSpotPopup
        spot={clicks.sameSpot}
        stores={stores}
        onSelect={clicks.selectFromSpot}
        onClose={clicks.closeSpot}
      />

      {mapContent.children}
    </Map>
  );
}
