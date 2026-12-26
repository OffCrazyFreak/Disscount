import { useState } from "react";
import { useTranslations } from "next-intl";

import {
  DEFAULT_AISLE_ORDER,
  walkOrder,
  type AisleId,
} from "@/lib/aisles/aisle-order";

function isDefaultOrder(order: readonly AisleId[]) {
  return order.every((id, index) => id === DEFAULT_AISLE_ORDER[index]);
}

/** The order being edited, and the line a screen reader hears after each move. */
export function useAisleOrderDraft() {
  const t = useTranslations("shoppingListDetail.aisleOrder");
  const tAisles = useTranslations("aisles");
  const [order, setOrder] = useState<AisleId[]>([...DEFAULT_AISLE_ORDER]);
  const [announcement, setAnnouncement] = useState("");

  function announcePlace(next: readonly AisleId[], id: AisleId) {
    setAnnouncement(
      t("moved", {
        name: tAisles(id),
        position: next.indexOf(id) + 1,
        total: next.length,
      }),
    );
  }

  function start(saved: string[] | null) {
    setOrder(walkOrder(saved));
    setAnnouncement("");
  }

  function move(id: AisleId, step: -1 | 1) {
    const from = order.indexOf(id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= order.length) return;

    const next = [...order];
    [next[from], next[to]] = [next[to], next[from]];
    setOrder(next);
    announcePlace(next, id);
  }

  function reset() {
    setOrder([...DEFAULT_AISLE_ORDER]);
    setAnnouncement(t("resetDone"));
  }

  return {
    order,
    // Drag reorders on every frame, so it announces only where the aisle lands.
    setOrder,
    announceDrop: (id: AisleId) => announcePlace(order, id),
    announcement,
    start,
    move,
    reset,
    isDefault: isDefaultOrder(order),
  };
}
