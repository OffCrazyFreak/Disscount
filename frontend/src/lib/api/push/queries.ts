import { authClient } from "@/lib/auth/client";
import apiClient from "@/lib/api/api-base";
import {
  pushSchema,
  type IPushChoice,
  type PushDto,
} from "@/lib/api/schemas/push/push";
import type { AppLocale } from "@/i18n/locales";
import type { IBrowserAddress } from "@/lib/push/browser-subscription";

export async function getPush(): Promise<PushDto> {
  const response = await apiClient.get<unknown>("/api/push/me");
  return pushSchema.parse(response.data);
}

/** With a choice it turns push on for the account; without one it only reports the browser. */
export async function savePushDevice(
  device: IBrowserAddress & { locale: AppLocale; choice?: IPushChoice },
): Promise<void> {
  await apiClient.put("/api/push/me/device", device);
}

export async function forgetPushDevice(
  headers: Record<string, string>,
): Promise<void> {
  // The account pin was captured before the browser subscription lookup, while sign-out clears it immediately.
  const response = await fetch("/api/push/me/device", {
    method: "DELETE",
    headers,
  });
  if (response.status === 401) authClient.$store.notify("$sessionSignal");
  if (!response.ok) throw new Error("Could not forget the push device");
}

/** Stops push on every other browser, also where the session ended by itself and only push was left. */
export async function forgetOtherPushDevices(): Promise<void> {
  await apiClient.delete("/api/push/me/other-devices");
}

export async function turnPushOff(
  locale: AppLocale,
  choice: IPushChoice,
): Promise<void> {
  await apiClient.post("/api/push/me/off", { locale, choice });
}

export async function setPushHour(
  hour: number,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.put("/api/push/me/hour", { hour }, { signal });
}
