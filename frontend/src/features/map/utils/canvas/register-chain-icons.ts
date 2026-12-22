import type { Map as MapLibreMap } from "maplibre-gl";

import {
  chainFromIconId,
  chainIconId,
  ICON_PIXEL_RATIO,
  renderChainIcon,
  renderSelectedFrame,
  SELECTED_FRAME_ID,
  SELECTED_STACK_FRAME_ID,
} from "@/features/map/utils/canvas/chain-icon";

export async function registerChainIcons(map: MapLibreMap, chains: string[]) {
  const drawn = [
    [SELECTED_FRAME_ID, () => renderSelectedFrame(false)],
    [SELECTED_STACK_FRAME_ID, () => renderSelectedFrame(true)],
  ] as const;

  for (const [id, render] of drawn) {
    if (!map.hasImage(id)) {
      map.addImage(id, render(), { pixelRatio: ICON_PIXEL_RATIO });
    }
  }

  // Leaving the page removes the map while icons draw, and a removed map throws on any image lookup.
  let removed = false;
  function markRemoved() {
    removed = true;
  }
  map.once("remove", markRemoved);

  await Promise.all(
    chains.map(async (chain) => {
      const id = chainIconId(chain);
      if (map.hasImage(id)) return;

      const icon = await renderChainIcon(chain);

      if (!removed && !map.hasImage(id))
        map.addImage(id, icon, { pixelRatio: ICON_PIXEL_RATIO });
    }),
  );

  map.off("remove", markRemoved);
}

// Upstream adds chains before we do, and MapLibre draws nothing for a pin with no image.
export function registerMissingChainIcons(map: MapLibreMap) {
  map.setMissingStyleImageResolver(async (id) => {
    const chain = chainFromIconId(id);
    if (chain) await registerChainIcons(map, [chain]);
  });
}
