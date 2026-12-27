"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  describeQueuedChange,
  type QueuedChangeAction,
} from "@/components/custom/offline/describe-queued-change";
import { discardQueuedChange } from "@/lib/offline/queue/discard-change";
import { areaOf, type IQueuedChange } from "@/lib/offline/queue/queued-change";

function unknownNameKey(action: QueuedChangeAction) {
  if (action.startsWith("list")) return "unknownList";
  if (action.startsWith("item")) return "unknownItem";
  if (action.startsWith("card")) return "unknownCard";
  return "unknownProduct";
}

const PLACE_KEYS = {
  watchlist: "watchlist",
  cards: "cards",
  favorites: "favorites",
  settings: "settings",
} as const;

interface IQueuedChangeRowProps {
  entry: IQueuedChange;
}

export default function QueuedChangeRow({ entry }: IQueuedChangeRowProps) {
  const t = useTranslations("common.offline.syncSheet");
  const queryClient = useQueryClient();
  const [isDiscarding, setIsDiscarding] = useState(false);

  const { action, name, amount, listTitle } = describeQueuedChange(
    queryClient,
    entry.change,
  );
  const area = areaOf(entry.change);
  const place = area === "lists" ? listTitle : t(PLACE_KEYS[area]);

  async function discard() {
    setIsDiscarding(true);
    try {
      await discardQueuedChange(queryClient, entry);
    } finally {
      setIsDiscarding(false);
    }
  }

  return (
    <li className="flex items-start gap-3 border-t py-3 first:border-t-0">
      <div className="min-w-0 flex-1 text-sm">
        <p className="break-words">
          {t(`action.${action}`, {
            name: name ?? t(unknownNameKey(action)),
            amount: amount ?? 1,
          })}
        </p>
        <p className="text-xs text-destructive">
          {place ? `${place} · ${t("refused")}` : t("refused")}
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
