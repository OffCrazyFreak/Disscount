import apiClient from "@/lib/api/api-base";

/** Stops push on every other browser, also where the session ended by itself and only push was left. */
export async function forgetOtherPushDevices(): Promise<void> {
  await apiClient.delete("/api/push/me/other-devices");
}
