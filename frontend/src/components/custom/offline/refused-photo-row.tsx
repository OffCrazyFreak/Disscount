"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { DIGITAL_CARD_QUERY_KEYS } from "@/lib/api/digital-cards/keys";
import type { DigitalCardDto } from "@/lib/api/types";
import { discardRefusedPhoto } from "@/lib/offline/card-photos/card-photo-outbox";
import type { IRefusedPhoto } from "@/lib/offline/card-photos/refused-photos-state";

interface IRefusedPhotoRowProps {
  photo: IRefusedPhoto;
}

export default function RefusedPhotoRow({ photo }: IRefusedPhotoRowProps) {
  const t = useTranslations("common.offline.syncSheet");
  const queryClient = useQueryClient();
  const [isDiscarding, setIsDiscarding] = useState(false);

  const cardName = queryClient
    .getQueryData<DigitalCardDto[]>(DIGITAL_CARD_QUERY_KEYS.me)
    ?.find((card) => card.id === photo.cardId)?.cardName;

  async function discard() {
    setIsDiscarding(true);
    try {
      await discardRefusedPhoto(queryClient, photo);
    } finally {
      setIsDiscarding(false);
    }
  }

  return (
    <li className="flex items-start gap-3 border-t py-3 first:border-t-0">
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words">
          {t(
            photo.op === "delete"
              ? "action.cardPhotoRemoved"
              : "action.cardPhotoAdded",
            { name: cardName ?? t("unknownCard") },
          )}
        </p>
        <p className="text-xs text-destructive">
          {`${t("cards")} · ${t("refused")}`}
        </p>
      </div>

      <Button
        variant="link"
        size="sm"
        className="h-auto shrink-0 p-0"
        loading={isDiscarding}
        onClick={discard}
      >
        {t("discard")}
      </Button>
    </li>
  );
}
