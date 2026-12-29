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
import { useFailedAccountData } from "@/hooks/runtime/use-failed-account-data";
import { useUser } from "@/context/user-context";
import { countEvent } from "@/lib/analytics/count-event";
import { useBellQuery } from "@/lib/api/notifications/hooks";
import { useExpiringCards } from "@/lib/notifications/use-expiring-cards";
import { useNewPriceDrops } from "@/lib/notifications/use-new-price-drops";
import { useOpenBellAfterLostTap } from "@/lib/push/opening/use-open-bell-after-lost-tap";
import { useOpenBellFromPush } from "@/lib/push/opening/use-open-bell-from-push";

interface INotificationsPopoverProps {
  /** Only one mounted bell should opt in, or they all open together. */
  openViaContext?: boolean;
  /** After a choice in the panel, for a surface that has to close with it. */
  onSelect?: () => void;
}

export default function NotificationsPopover({
  openViaContext = false,
  onSelect,
}: INotificationsPopoverProps) {
  const t = useTranslations("common.notifications");
  const titleId = useId();
  const { openBellSignal } = useNotifications();
  const { isAuthenticated } = useUser();
  const bell = useBellQuery({ enabled: isAuthenticated });
  const { retry } = useFailedAccountData(bell);
  const { count: newDrops } = useNewPriceDrops();
  const newCards = useExpiringCards().filter((card) => card.isNew).length;
  const count = newDrops + newCards;

  const [isOpen, setIsOpen] = useState(false);

  // Seeded with the current signal so a remount replays nothing; only a bump while mounted counts as a request.
  const lastHandledSignal = useRef(openBellSignal);

  function open() {
    setIsOpen(true);
    if (!isOpen) countEvent("bell-opened");
  }

  const openOnRequest = useEffectEvent(open);

  useOpenBellFromPush(openViaContext, open);
  useOpenBellAfterLostTap({
    isEnabled: openViaContext && isAuthenticated,
    open,
  });

  function handleSelect() {
    setIsOpen(false);
    onSelect?.();
  }

  useEffect(() => {
    if (!openViaContext || openBellSignal === lastHandledSignal.current) return;

    lastHandledSignal.current = openBellSignal;
    openOnRequest();
  }, [openViaContext, openBellSignal]);

  return (
    <Popover
      open={isOpen}
      onOpenChange={(next) => (next ? open() : setIsOpen(false))}
    >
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
          onRetry={retry}
          onSelect={handleSelect}
        />
      </PopoverContent>
    </Popover>
  );
}
