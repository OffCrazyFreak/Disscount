"use client";

import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useUser } from "@/context/user-context";
import {
  MAX_FAVORITE_STORES,
  useFavoriteStoreChanges,
  useFavoriteStoresQuery,
} from "@/lib/api/favorite-stores/hooks";
import { openModalUrl } from "@/lib/modal/modal-navigation";

export function useFavoriteStores() {
  const t = useTranslations("map.favorites");
  // Offline at launch the saved account still stars; the queue checks the session before sending.
  const { isAuthenticated, canShowAccountData } = useUser();
  const query = useFavoriteStoresQuery({ enabled: isAuthenticated });
  const changes = useFavoriteStoreChanges();

  const keys = canShowAccountData
    ? (query.data ?? []).map((favorite) => favorite.storeKey)
    : [];

  function toggle(storeKey: string) {
    if (!canShowAccountData) {
      openModalUrl({ name: "login" });
      return;
    }

    // Every save replaces the whole list, so one built before the saved list arrived would erase it.
    if (query.data === undefined) {
      toast.error(t("saveFailed"));
      return;
    }

    const isRemoval = keys.includes(storeKey);

    if (!isRemoval && keys.length >= MAX_FAVORITE_STORES) {
      toast.error(t("limit", { max: MAX_FAVORITE_STORES }));
      return;
    }

    const next = isRemoval
      ? keys.filter((key) => key !== storeKey)
      : [...keys, storeKey];

    changes.save(next).catch(() => toast.error(t("saveFailed")));
  }

  return { keys, isFavorite: (key: string) => keys.includes(key), toggle };
}
