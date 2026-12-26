import type { DirectoryStoreDto } from "@/lib/api/schemas";
import { squaresAround } from "@/lib/offline/prices/files/squares";
import type { ILatLon } from "@/utils/geo/distance";
import { toStoreKey } from "@/utils/geo/store-key";
import { townCenter } from "@/utils/geo/store-towns";

export const DEFAULT_RADIUS_KM = 5;

interface IChosenPlaces {
  stores: DirectoryStoreDto[];
  /** Pinned towns, by the key they are saved under */
  towns: string[];
  /** Favourite stores, as the map keys them */
  favorites: string[];
  position: ILatLon | null;
  radiusKm: number;
}

/** The squares worth keeping, where the person is now first, then towns and favourite stores in their own order. */
export function wantedSquares({
  stores,
  towns,
  favorites,
  position,
  radiusKm,
}: IChosenPlaces): string[] {
  const byKey = new Map(
    stores.map((store) => [toStoreKey(store.chain, store.code), store]),
  );
  const centers = [
    position,
    ...towns.map((town) => townCenter(stores, town)),
  ].flatMap((center) => (center ? [center] : []));
  const ofFavorites = favorites.flatMap((key) => {
    const store = byKey.get(key);

    return store && store.lat !== null && store.lon !== null
      ? squaresAround({ lat: store.lat, lon: store.lon }, 0)
      : [];
  });

  return [
    ...new Set([
      ...centers.flatMap((center) => squaresAround(center, radiusKm)),
      ...ofFavorites,
    ]),
  ];
}
