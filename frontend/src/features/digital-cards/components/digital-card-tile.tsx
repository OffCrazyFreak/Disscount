"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import CardFaceBack from "@/features/digital-cards/components/card-face-back";
import CardFaceFront from "@/features/digital-cards/components/card-face-front";
import PinToggleButton from "@/features/digital-cards/components/pin-toggle-button";
import { useCardRefusal } from "@/features/digital-cards/hooks/use-card-refusal";
import QueuedChangeChip from "@/components/custom/offline/queued-change-chip";
import { useFinePointer } from "@/hooks/viewport/use-fine-pointer";
import type { DigitalCardDto } from "@/lib/api/types";
import { openModalUrl } from "@/lib/modal/modal-navigation";
import { cn } from "@/lib/utils";
import { cardTileStyle } from "@/features/digital-cards/utils/palette/card-tile-style";
import { textColorFor } from "@/utils/ui/color-contrast";

interface IDigitalCardTileProps {
  card: DigitalCardDto;
}

export default function DigitalCardTile({ card }: IDigitalCardTileProps) {
  const t = useTranslations("digitalCards");
  const finePointer = useFinePointer();
  // The back face draws a barcode, so only pay for it once a cursor has actually visited.
  const [visited, setVisited] = useState(false);
  const archived = Boolean(card.archivedAt);
  const ink = textColorFor(card.cardColor);
  const { isRefused, isRefusedDelete } = useCardRefusal(card.id);

  return (
    <div
      className={cn(
        "group/tile relative aspect-[3/2] [perspective:1000px]",
        isRefusedDelete && "opacity-60",
        finePointer &&
          "motion-safe:hover:[--tile-shadow:var(--tile-shadow-lift)]",
      )}
      style={cardTileStyle(card.cardColor, ink, archived)}
      onPointerEnter={() => finePointer && setVisited(true)}
    >
      <div
        aria-hidden="true"
        className={cn(
          "absolute inset-0 [transform-style:preserve-3d]",
          finePointer &&
            "motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover/tile:[transform:translateY(-2px)_rotateY(180deg)]",
        )}
      >
        <CardFaceFront card={card} textColor={ink} />
        {finePointer && visited && <CardFaceBack card={card} />}
      </div>

      <button
        type="button"
        aria-label={t(archived ? "tile.openArchived" : "tile.open", {
          store: card.storeName,
          name: card.cardName,
        })}
        onClick={() =>
          openModalUrl({ name: "digital-card", action: "view", id: card.id })
        }
        className="absolute inset-0 z-[1] cursor-pointer rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      />

      <QueuedChangeChip
        isRefused={isRefused}
        onColor
        className="absolute! right-2 bottom-2"
      />

      <PinToggleButton
        cardId={card.id}
        cardName={card.cardName}
        pinned={Boolean(card.pinnedAt)}
      />
    </div>
  );
}
