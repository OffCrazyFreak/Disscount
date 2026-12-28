import type { ILatLon } from "@/utils/geo/distance";

export const STILL_FOLDER = "/map-still/v1";

const TILE_ZOOM = 11;
export const TILE_SIZE = 512;
export const TILES_ACROSS = 2 ** TILE_ZOOM;

// Half of the largest screen the still fills.
const REACH = { x: 1280, y: 720 };

// How far from the middle a square may start and still show on a phone, a tablet, a laptop or a low screen.
const PHONE_X = 215;
const TABLET_X = 512;
const LAPTOP_X = 768;
const LOW_Y = 480;

export interface IStillTile {
  url: string;
  /** Pixels from the middle of the map. */
  left: number;
  top: number;
  size: number;
  /** The narrowest screen that shows it. */
  screen: "phone" | "tablet" | "laptop" | "wide";
  onlyTall: boolean;
}

function toTilePosition({ lat, lon }: ILatLon) {
  const sine = Math.sin((lat * Math.PI) / 180);

  return {
    x: ((lon + 180) / 360) * TILES_ACROSS,
    y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * TILES_ACROSS,
  };
}

/** From the middle of the map to the nearest edge of a square. */
function gapTo(start: number, size: number): number {
  return Math.max(start, -(start + size), 0);
}

function narrowestScreen(gap: number): IStillTile["screen"] {
  if (gap < PHONE_X) return "phone";
  if (gap < TABLET_X) return "tablet";

  return gap < LAPTOP_X ? "laptop" : "wide";
}

/** The drawn squares around a starting point, enlarged when the map opens closer than they were drawn. */
export function stillTilesAround({
  zoom,
  ...point
}: ILatLon & { zoom: number }): IStillTile[] {
  const size = TILE_SIZE * 2 ** (zoom - TILE_ZOOM);
  const middle = toTilePosition(point);
  const tiles: IStillTile[] = [];

  const lastX = Math.floor(middle.x + REACH.x / size);
  const lastY = Math.floor(middle.y + REACH.y / size);

  for (let x = Math.floor(middle.x - REACH.x / size); x <= lastX; x++) {
    for (let y = Math.floor(middle.y - REACH.y / size); y <= lastY; y++) {
      const left = Math.round((x - middle.x) * size);
      const top = Math.round((y - middle.y) * size);

      tiles.push({
        url: `${STILL_FOLDER}/${x}/${y}.webp`,
        left,
        top,
        size,
        screen: narrowestScreen(gapTo(left, size)),
        onlyTall: gapTo(top, size) >= LOW_Y,
      });
    }
  }

  return tiles;
}
