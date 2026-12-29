"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import PushSwitchRow from "@/components/custom/push/push-switch-row";
import { usePush } from "@/lib/push/use-push";

/** The way back after "Ne sada", where its use is plain; it goes once push is on. */
export default function WatchlistPushSwitch() {
  const t = useTranslations("push");
  const { isOffered, isOn } = usePush();
  // Stays after turning on here, so the switch does not vanish under the finger.
  const [wasShown, setWasShown] = useState(false);

  if (!isOffered || (isOn && !wasShown)) return null;
  if (!wasShown) setWasShown(true);

  return (
    <div className="border-t pt-2">
      <PushSwitchRow
        description={isOn ? t("description") : t("offDescription")}
        source="WATCH_WINDOW"
      />
    </div>
  );
}
