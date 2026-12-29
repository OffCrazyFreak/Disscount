import type { AppLocale } from "@/i18n/locales";
import apiClient from "@/lib/api/api-base";
import {
  weeklyEmailSettingsSchema,
  type EmailDto,
  type WeeklyEmailSource,
} from "@/lib/api/schemas/push/weekly-email";

export const WEEKLY_EMAIL_KEY = ["weekly-email", "me"] as const;

export async function getWeeklyEmail(): Promise<EmailDto> {
  const response = await apiClient.get<unknown>("/api/email/me");
  return weeklyEmailSettingsSchema.parse(response.data);
}

export async function turnWeeklyEmail(change: {
  isOn: boolean;
  locale: AppLocale;
  choice: { source: WeeklyEmailSource; textVersion: string };
}): Promise<void> {
  await apiClient.put("/api/email/me/switch", change);
}

export async function setWeeklyEmailDay(
  day: number,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.put("/api/email/me/day", { day }, { signal });
}
