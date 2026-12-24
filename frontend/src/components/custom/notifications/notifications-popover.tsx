"use client";

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import BellPanel from "@/components/custom/notifications/components/bell-panel";
import BellRingIcon from "@/components/icons/bell-ring-icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useNotifications } from "@/context/notifications/notifications-context";
import { useUser } from "@/context/user-context";
import { useBellQuery, useMarkSeen } from "@/lib/api/notifications/hooks";
import { useNewPriceDrops } from "@/lib/notifications/use-new-price-drops";

interface INotificationsPopoverProps {
  /** Only one mounted bell should opt in, or they all open together. */
  openViaContext?: boolean;
}

export default function NotificationsPopover({
  openViaContext = false,
}: INotificationsPopoverProps) {
  const t = useTranslations("common.notifications");
  const titleId = useId();
  const { openBellSignal } = useNotifications();
  const { isAuthenticated } = useUser();
  const bell = useBellQuery({ enabled: isAuthenticated });
  const { newIds, count } = useNewPriceDrops();
  const { mutate: markSeen } = useMarkSeen();

  const [isOpen, setIsOpen] = useState(false);
  const [newAtOpen, setNewAtOpen] = useState<string[]>([]);

  // Seeded with the current signal so a remount replays nothing; only a bump while mounted counts as a request.
  const lastHandledSignal = useRef(openBellSignal);

  function handleOpenChange(open: boolean) {
    setIsOpen(open);
    if (!open) return;

    setNewAtOpen(newIds);
    if (newIds.length > 0) markSeen(newIds);
  }

  const openOnRequest = useEffectEvent(() => handleOpenChange(true));

  useEffect(() => {
    if (!openViaContext || openBellSignal === lastHandledSignal.current) return;

    lastHandledSignal.current = openBellSignal;
    openOnRequest();
  }, [openViaContext, openBellSignal]);

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? t("labelWithCount", { count }) : t("label")}
        >
          <BellRingIcon aria-hidden="true" />

          {count > 0 && (
            <Badge size="count" className="absolute -top-0.5 -right-1">
              {count}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        collisionPadding={8}
        aria-labelledby={titleId}
        className="w-[calc(100vw-1rem)] overflow-hidden p-0 text-foreground sm:w-96"
      >
        <BellPanel
          titleId={titleId}
          bell={bell.data}
          isLoading={bell.isLoading}
          newAtOpen={newAtOpen}
          onSelect={() => setIsOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
