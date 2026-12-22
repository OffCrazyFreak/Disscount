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

  await Promise.all(
    chains.map(async (chain) => {
      const id = chainIconId(chain);
      if (map.hasImage(id)) return;

      const icon = await renderChainIcon(chain);

      // Closing the page or losing the graphics context drops the style while icons draw, and lookups then throw.
      if (map.style && !map.hasImage(id))
        map.addImage(id, icon, { pixelRatio: ICON_PIXEL_RATIO });
    }),
  );
}

// Upstream adds chains before we do, and MapLibre draws nothing for a pin with no image.
export function registerMissingChainIcons(map: MapLibreMap) {
  map.setMissingStyleImageResolver(async (id) => {
    const chain = chainFromIconId(id);
    if (chain) await registerChainIcons(map, [chain]);
  });
}
