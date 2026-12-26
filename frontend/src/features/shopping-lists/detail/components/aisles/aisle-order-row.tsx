"use client";

import { useRef } from "react";
import { ChevronDown, ChevronUp, GripVertical } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import type { AisleId } from "@/lib/aisles/aisle-order";

interface IAisleOrderRowProps {
  aisleId: AisleId;
  position: number;
  total: number;
  onMove: (aisleId: AisleId, step: -1 | 1) => void;
  onDrop: (aisleId: AisleId) => void;
}

export default function AisleOrderRow({
  aisleId,
  position,
  total,
  onMove,
  onDrop,
}: IAisleOrderRowProps) {
  const t = useTranslations("shoppingListDetail.aisleOrder");
  const name = useTranslations("aisles")(aisleId);
  const controls = useDragControls();
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);

  // Reordering moves this row's node, which drops focus, and at an end the pressed button turns disabled.
  function move(step: -1 | 1) {
    onMove(aisleId, step);

    const reachesEnd = step < 0 ? position === 1 : position === total - 2;
    const pressed = step < 0 ? upRef : downRef;
    const other = step < 0 ? downRef : upRef;
    requestAnimationFrame(() =>
      (reachesEnd ? other : pressed).current?.focus(),
    );
  }

  return (
    <Reorder.Item
      value={aisleId}
      dragListener={false}
      dragControls={controls}
      onDragEnd={() => onDrop(aisleId)}
      className="flex items-center gap-1 rounded-md border bg-card py-1 pr-1 pl-2"
    >
      {/* Pointer only; the buttons beside it move the aisle for keyboards and screen readers. */}
      <span
        aria-hidden="true"
        onPointerDown={(event) => controls.start(event)}
        className="cursor-grab touch-none p-1 text-muted-foreground active:cursor-grabbing"
      >
        <GripVertical className="size-4" />
      </span>

      <span className="min-w-0 flex-1 truncate text-sm">{name}</span>

      <Button
        ref={upRef}
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("moveUp", { name })}
        disabled={position === 0}
        onClick={() => move(-1)}
      >
        <ChevronUp aria-hidden="true" />
      </Button>
      <Button
        ref={downRef}
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("moveDown", { name })}
        disabled={position === total - 1}
        onClick={() => move(1)}
      >
        <ChevronDown aria-hidden="true" />
      </Button>
    </Reorder.Item>
  );
}
