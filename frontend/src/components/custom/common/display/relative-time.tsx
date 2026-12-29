"use client";

import { useLocale } from "next-intl";

import { useCurrentMinute } from "@/hooks/runtime/use-current-minute";
import { formatRelativeTime, parseServerDate } from "@/utils/format/date";
import { formatDateTime } from "@/utils/format/strings";

interface IRelativeTimeProps {
  value?: string | null;
}

export default function RelativeTime({ value }: IRelativeTimeProps) {
  const now = useCurrentMinute();
  const locale = useLocale();

  const timestamp = value ? parseServerDate(value).getTime() : Number.NaN;
  if (Number.isNaN(timestamp)) return <>-</>;

  const absolute = formatDateTime(value, locale);

  if (!now) return <span>{absolute}</span>;

  return (
    <span title={absolute}>{formatRelativeTime(timestamp, now, locale)}</span>
  );
}
