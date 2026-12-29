"use client";

import { useQueryClient } from "@tanstack/react-query";

import { userService, preferencesService } from "@/lib/api";
import { useUser } from "@/context/user-context";
import type { UserDto } from "@/lib/api/types";
import type { ISaveJobRunners } from "@/components/custom/settings/settings-save-jobs";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { saveOrQueue } from "@/lib/offline/queue/sending/save-or-queue";
import { toPinnedPlaces } from "@/utils/geo/place-options";
import { toPinnedStores } from "@/lib/api/preferences/to-pinned-stores";

function withoutImage(user: UserDto): Partial<UserDto> {
  const profile: Partial<UserDto> = { ...user };
  delete profile.image;

  return profile;
}

export function useSettingsSaveRunners() {
  const { user, mergeUser, updatePinnedStores, updatePinnedPlaces } = useUser();

  const queryClient = useQueryClient();

  const userMutation = userService.useUpdateCurrentUser();
  const uploadAvatarMutation = userService.useUploadAvatar();
  const removeAvatarMutation = userService.useRemoveAvatar();
  const storesMutation = preferencesService.useUpdatePinnedStores();
  const placesMutation = preferencesService.useUpdatePinnedPlaces();

  const runners: ISaveJobRunners = {
    // Merged without pins or image: the stores and avatar jobs race this one and own those fields.
    saveUser: (patch) =>
      saveOrQueue(
        queryClient,
        { kind: "profilePatch", data: patch },
        async () =>
          mergeUser(withoutImage(await userMutation.mutateAsync(patch))),
      ),
    // The id lets mergeUser drop an answer that lands after another account took over.
    uploadAvatar: async (avatar) => {
      if (!user) throw new Error("Session not checked"); // A photo cannot wait in the queue.
      const { id, image } = await uploadAvatarMutation.mutateAsync(avatar);
      mergeUser({ id, image });
    },
    removeAvatar: async () => {
      if (!user) throw new Error("Session not checked");
      const { id, image } = await removeAvatarMutation.mutateAsync();
      mergeUser({ id, image });
    },
    // Captured before the request, because an empty answer names no account.
    saveStores: (chainCodes) => {
      const savedFor = getCacheIdentity();

      return saveOrQueue(
        queryClient,
        { kind: "pinnedStoresPut", chainCodes },
        async () => {
          const stores = await storesMutation.mutateAsync({
            stores: toPinnedStores(chainCodes),
          });
          updatePinnedStores(stores, savedFor);
        },
      );
    },
    savePlaces: (placeKeys) => {
      const savedFor = getCacheIdentity();

      return saveOrQueue(
        queryClient,
        { kind: "pinnedPlacesPut", placeKeys },
        async () => {
          const places = await placesMutation.mutateAsync({
            places: toPinnedPlaces(placeKeys),
          });
          updatePinnedPlaces(places, savedFor);
        },
      );
    },
  };

  return {
    runners,
    saving:
      userMutation.isPending ||
      uploadAvatarMutation.isPending ||
      removeAvatarMutation.isPending ||
      storesMutation.isPending ||
      placesMutation.isPending,
  };
}
