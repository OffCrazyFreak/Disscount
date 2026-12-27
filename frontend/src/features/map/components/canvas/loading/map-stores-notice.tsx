"use client";

import MapLoadState from "@/features/map/components/canvas/loading/map-load-state";
import type { IMapViewModel } from "@/features/map/hooks/use-map-view-model";

interface IMapStoresNoticeProps {
  model: Pick<IMapViewModel, "status" | "retry">;
}

/** A map without pins reads as a place without stores, so the closed search says why there are none. */
export default function MapStoresNotice({ model }: IMapStoresNoticeProps) {
  return (
    <div className="absolute inset-x-3 top-[calc(var(--header-bottom)+--spacing(3))] z-[2] mx-auto w-fit max-w-[calc(100%-1.5rem)] rounded-2xl border bg-background shadow-lg md:mx-0 md:max-w-[calc(100%-26.25rem)]">
      <MapLoadState status={model.status} onRetry={() => void model.retry()} />
    </div>
  );
}
