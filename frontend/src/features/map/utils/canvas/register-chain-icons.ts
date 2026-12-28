import type { Map as MapLibreMap } from "maplibre-gl";

import {
  chainFromIconId,
  chainIconId,
  ICON_PIXEL_RATIO,
  loadChainIcon,
  renderChainIcon,
  renderSelectedFrame,
  SELECTED_FRAME_ID,
  SELECTED_STACK_FRAME_ID,
} from "@/features/map/utils/canvas/chain-icon";

export function registerChainIcons(map: MapLibreMap, chains: string[]) {
  const drawn = [
    [SELECTED_FRAME_ID, () => renderSelectedFrame(false)],
    [SELECTED_STACK_FRAME_ID, () => renderSelectedFrame(true)],
  ] as const;

  for (const [id, render] of drawn) {
    if (!map.hasImage(id)) {
      map.addImage(id, render(), { pixelRatio: ICON_PIXEL_RATIO });
    }
  }

  const style = map.style;
  for (const chain of chains) {
    const id = chainIconId(chain);
    if (map.hasImage(id)) continue;

    map.addImage(id, renderChainIcon(chain), { pixelRatio: ICON_PIXEL_RATIO });
    void loadChainIcon(chain).then((icon) => {
      // A late logo belongs only to the style that registered the initial.
      if (icon && map.style && map.style === style && map.hasImage(id)) {
        map.updateImage(id, icon);
        map.triggerRepaint();
      }
    });
  }
}

// Upstream adds chains before we do, and MapLibre draws nothing for a pin with no image.
export function registerMissingChainIcons(map: MapLibreMap) {
  map.setMissingStyleImageResolver(async (id) => {
    const chain = chainFromIconId(id);
    if (chain) registerChainIcons(map, [chain]);
  });
}
