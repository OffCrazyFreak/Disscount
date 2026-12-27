import {
  updatePinnedPlaces,
  updatePinnedStores,
} from "@/lib/api/preferences/queries";
import { setPushHour } from "@/lib/api/push/queries";
import { updateCurrentUser } from "@/lib/api/users/queries";
import { setWeeklyEmailDay } from "@/lib/api/weekly-email/queries";
import type { SettingsChange } from "@/lib/offline/queue/queued-change";
import { toPinnedPlaces } from "@/utils/geo/place-options";
import { toPinnedStores } from "@/lib/api/preferences/to-pinned-stores";

export async function sendSettingsChange(
  change: SettingsChange,
  signal?: AbortSignal,
): Promise<void> {
  switch (change.kind) {
    case "profilePatch":
      await updateCurrentUser(change.data, signal);
      return;
    case "pinnedStoresPut":
      await updatePinnedStores(
        { stores: toPinnedStores(change.chainCodes) },
        signal,
      );
      return;
    case "pinnedPlacesPut":
      await updatePinnedPlaces(
        { places: toPinnedPlaces(change.placeKeys) },
        signal,
      );
      return;
    case "pushHourPut":
      await setPushHour(change.hour, signal);
      return;
    case "emailDayPut":
      await setWeeklyEmailDay(change.day, signal);
      return;
    default:
      // Kept and tried again: a newer tab queued a kind this code cannot send.
      throw new Error("unknown queued change");
  }
}
