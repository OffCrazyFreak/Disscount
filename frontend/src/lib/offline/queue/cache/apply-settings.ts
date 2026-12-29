import type { EmailDto } from "@/lib/api/schemas/push/weekly-email";
import type { PushDto } from "@/lib/api/schemas/push/push";
import type { UserDto, UserRequest } from "@/lib/api/types";
import type { IQueuedChange } from "@/lib/offline/queue/queued-change";
import { toPinnedPlaces } from "@/utils/geo/place-options";
import { toPinnedStores } from "@/lib/api/preferences/to-pinned-stores";

// The server stamps consent with a time, so a waiting yes shows the time it was given.
function consentTime(
  isOn: boolean | undefined,
  current: string | null,
  queuedAt: number,
) {
  if (isOn === undefined) return current;
  return isOn ? (current ?? new Date(queuedAt).toISOString()) : null;
}

function patchProfile(
  user: UserDto,
  patch: UserRequest,
  queuedAt: number,
): UserDto {
  const { newsletter, feedbackContact, ...fields } = patch;

  return {
    ...user,
    ...(fields.username !== undefined && { username: fields.username }),
    ...(fields.acquisitionChannel !== undefined && {
      acquisitionChannel: fields.acquisitionChannel,
    }),
    ...(fields.onboardingOutcome !== undefined && {
      onboardingOutcome: fields.onboardingOutcome,
    }),
    newsletterEnabledAt: consentTime(
      newsletter,
      user.newsletterEnabledAt,
      queuedAt,
    ),
    feedbackContactEnabledAt: consentTime(
      feedbackContact,
      user.feedbackContactEnabledAt,
      queuedAt,
    ),
  };
}

export function applyToProfile(user: UserDto, entry: IQueuedChange): UserDto {
  const { change } = entry;

  switch (change.kind) {
    case "profilePatch":
      return patchProfile(user, change.data, entry.queuedAt);
    case "pinnedStoresPut":
      return {
        ...user,
        pinnedStores: toPinnedStores(change.chainCodes).map((store) => ({
          ...store,
          id: store.storeApiId,
          userId: user.id,
        })),
      };
    case "pinnedPlacesPut":
      return {
        ...user,
        pinnedPlaces: toPinnedPlaces(change.placeKeys).map((place) => ({
          ...place,
          id: place.placeApiId,
          userId: user.id,
        })),
      };
    default:
      return user;
  }
}

export function applyToPush(push: PushDto, { change }: IQueuedChange): PushDto {
  return change.kind === "pushHourPut" ? { ...push, hour: change.hour } : push;
}

export function applyToWeeklyEmail(
  email: EmailDto,
  { change }: IQueuedChange,
): EmailDto {
  return change.kind === "emailDayPut" ? { ...email, day: change.day } : email;
}
