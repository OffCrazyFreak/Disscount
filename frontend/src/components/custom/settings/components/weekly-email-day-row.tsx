"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import SettingRow from "@/components/custom/settings/ui/setting-row";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatLocale } from "@/i18n/formatting";
import { useWeeklyEmail } from "@/lib/weekly-email/use-weekly-email";

// Monday first, as in all five languages.
const DAYS = [1, 2, 3, 4, 5, 6, 7];

export default function WeeklyEmailDayRow() {
  const t = useTranslations("weeklyEmail");
  const locale = useLocale();
  const id = useId();
  const { day, setDay } = useWeeklyEmail();
  const [pendingDay, setPendingDay] = useState<number | null>(null);

  const weekday = new Intl.DateTimeFormat(formatLocale(locale), {
    weekday: "long",
    timeZone: "UTC",
  });

  /** 2024 began on a Monday. */
  function nameOf(option: number) {
    return weekday.format(Date.UTC(2024, 0, option));
  }

  async function change(value: string) {
    if (pendingDay !== null) return;

    setPendingDay(Number(value));
    await setDay(Number(value)).catch(() => toast.error(t("failed")));
    setPendingDay(null);
  }

  return (
    <SettingRow
      id={id}
      className="py-2"
      label={t("day")}
      description={t("dayDescription")}
      control={
        <Select
          value={String(pendingDay ?? day)}
          onValueChange={(value) => void change(value)}
        >
          <SelectTrigger
            className="w-36"
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-description`}
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            {DAYS.map((option) => (
              <SelectItem key={option} value={String(option)}>
                {nameOf(option)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
    />
  );
}
