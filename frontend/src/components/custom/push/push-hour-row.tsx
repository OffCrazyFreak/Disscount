"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import SettingRow from "@/components/custom/settings/ui/setting-row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePush } from "@/lib/push/use-push";

// The hours the server takes (PushHourRequest).
const HOURS = Array.from({ length: 14 }, (_, index) => index + 8);

function clock(hour: number) {
  return `${String(hour).padStart(2, "0")}:00`;
}

export default function PushHourRow() {
  const t = useTranslations("push.hour");
  const id = useId();
  const { hour, setHour } = usePush();
  const [pendingHour, setPendingHour] = useState<number | null>(null);

  async function change(value: string) {
    if (pendingHour !== null) return;

    setPendingHour(Number(value));
    await setHour(Number(value)).catch(() => toast.error(t("failed")));
    setPendingHour(null);
  }

  return (
    <SettingRow
      id={id}
      className="py-2"
      label={t("label")}
      description={t("description")}
      control={
        <Select
          value={String(pendingHour ?? hour)}
          onValueChange={(value) => void change(value)}
        >
          <SelectTrigger
            className="w-28"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-description`}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            {HOURS.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {clock(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}
