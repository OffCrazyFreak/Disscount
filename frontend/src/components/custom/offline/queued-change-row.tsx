"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  describeQueuedChange,
  type QueuedChangeAction,
} from "@/components/custom/offline/describe-queued-change";
import { discardQueuedChange } from "@/lib/offline/list-queue/discard-change";
import type { IQueuedChange } from "@/lib/offline/list-queue/queued-change";
import { cn } from "@/lib/utils";

function unknownNameKey(action: QueuedChangeAction) {
  if (action.startsWith("list")) return "unknownList";
  if (action.startsWith("item")) return "unknownItem";
  return "unknownProduct";
}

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
  const isRefused = entry.status === "failed";
  const place = "listId" in entry.change ? listTitle : t("watchlist");
  const state = isRefused ? t("refused") : t("waiting");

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
        <p
          className={cn(
            "text-xs",
            isRefused ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {place ? `${place} · ${state}` : state}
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
