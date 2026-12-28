import { BOUNDS } from "@/lib/store-locations/croatia-bounds";
import {
  PLACE_PATTERN,
  PLACE_TIMING,
} from "@/features/map/utils/view/ip-location";
import {
  STILL_FOLDER,
  TILE_SIZE,
  TILES_ACROSS,
} from "@/features/map/utils/view/still/still-tiles";

// Repeats the sums of readIpLocation and stillTilesAround, because React starts after the first paint.
export const PLACE_STILL_SCRIPT = `(() => {
  const script = document.currentScript;
  const still = script.parentElement;
  if (location.hash.startsWith("#map=")) {
    still.hidden = true;
    return;
  }

  const visit = performance.getEntriesByType("navigation")[0];
  const place = (visit?.serverTiming ?? []).find((t) => t.name === "${PLACE_TIMING}");
  const found = place?.description.match(${PLACE_PATTERN});
  if (!found) return;

  const [lat, lon] = [Number(found[1]), Number(found[2])];
  if (!(lat >= ${BOUNDS.minLat} && lat <= ${BOUNDS.maxLat} && lon >= ${BOUNDS.minLon} && lon <= ${BOUNDS.maxLon})) return;

  const sine = Math.sin((Math.round(lat * 100) / 100) * Math.PI / 180);
  const x = (Math.round(lon * 100) / 100 + 180) / 360 * ${TILES_ACROSS};
  const y = (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * ${TILES_ACROSS};
  const reachX = innerWidth / 2 / ${TILE_SIZE};
  const reachY = innerHeight / 2 / ${TILE_SIZE};
  let squares = "";

  for (let column = Math.floor(x - reachX); column <= x + reachX; column++) {
    for (let row = Math.floor(y - reachY); row <= y + reachY; row++) {
      const left = Math.round((column - x) * ${TILE_SIZE});
      const top = Math.round((row - y) * ${TILE_SIZE});
      squares += '<img src="${STILL_FOLDER}/' + column + "/" + row + '.webp" alt="" fetchpriority="high" style="position:absolute;max-width:none;width:${TILE_SIZE}px;height:${TILE_SIZE}px;left:' + left + "px;top:" + top + 'px">';
    }
  }

  script.previousElementSibling.innerHTML = squares;
  still.dataset.placed = "";
})()`;
