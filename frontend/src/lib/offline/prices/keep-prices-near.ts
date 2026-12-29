import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";

import type { DirectoryStoreDto } from "@/lib/api/schemas";
import { isOffline } from "@/lib/api/query-client-defaults";
import { isStopped } from "@/lib/offline/prices/files/fetch-price-files";
import { refreshOfflinePrices } from "@/lib/offline/prices/files/refresh-offline-prices";
import {
  DEFAULT_RADIUS_KM,
  wantedSquares,
} from "@/lib/offline/prices/files/wanted-squares";
import { wantsToSaveData } from "@/lib/offline/save-data";
import { isGeolocationGranted } from "@/utils/browser/geolocation-permission";
import { getAppStorage } from "@/utils/browser/storage/core";
import type { ILatLon } from "@/utils/geo/distance";

// A town is enough here, so a position from the last hour saves the phone's battery.
const POSITION_OPTIONS: PositionOptions = {
  maximumAge: 60 * 60 * 1000,
  timeout: 10_000,
};

// Only when already allowed: these files are no reason to ask for the location.
async function allowedPosition(): Promise<ILatLon | null> {
  if (!(await isGeolocationGranted())) return null;

  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => resolve(null),
      POSITION_OPTIONS,
    ),
  );
}

function isOff(): boolean {
  return getAppStorage().offlinePrices?.isOff ?? false;
}

export interface IKeptPlaces {
  stores: DirectoryStoreDto[];
  towns: string[];
  favorites: string[];
}

/** Downloads the prices around the person's places when they are a day old or a place is new. False when it failed. */
export async function keepPricesNear(
  places: IKeptPlaces,
  { force = false } = {},
): Promise<boolean> {
  if (isOff() || (!force && wantsToSaveData())) return true;

  try {
    const position = await allowedPosition();

    const radiusKm =
      getAppStorage().offlinePrices?.radiusKm ?? DEFAULT_RADIUS_KM;

    await refreshOfflinePrices({
      wanted: wantedSquares({ ...places, position, radiusKm }),
      force,
      isOff,
    });

    return true;
  } catch (error) {
    // Switched off while downloading, which is what the person asked for.
    if (isOff()) return true;

    // A dropped or stalled connection is ordinary, and the next opening tries again.
    const isConnection =
      isOffline() || error instanceof TypeError || isStopped(error);

    if (!isConnection) {
      withBrowserSentry((sentry) =>
        sentry.captureException(error, { tags: { source: "offline-prices" } }),
      );
    }

    return false;
  }
}
