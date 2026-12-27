"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

import { useFailedAccountData } from "@/hooks/runtime/use-failed-account-data";
import { useUser } from "@/context/user-context";
import {
  MAX_FAVORITE_STORES,
  useFavoriteStoreChanges,
  useFavoriteStoresQuery,
} from "@/lib/api/favorite-stores/hooks";
import { FAVORITE_STORE_QUERY_KEYS } from "@/lib/api/favorite-stores/keys";
import { openModalUrl } from "@/lib/modal/modal-navigation";

export function useFavoriteStores() {
  const t = useTranslations("map.favorites");
  // Offline at launch the saved account still stars; the queue checks the session before sending.
  const { isAuthenticated, canShowAccountData, hasRememberedAccount } =
    useUser();
  const query = useFavoriteStoresQuery({ enabled: isAuthenticated });
  const { hasFailed, retry } = useFailedAccountData(query);
  const changes = useFavoriteStoreChanges();
  const queryClient = useQueryClient();

  const keys = canShowAccountData
    ? (query.data ?? []).map((favorite) => favorite.storeKey)
    : [];

  function toggle(storeKey: string) {
    if (!canShowAccountData) {
      openModalUrl({ name: "login" });
      return;
    }

    const isStale =
      hasRememberedAccount ||
      (!isAuthenticated &&
        !!queryClient.getQueryState(FAVORITE_STORE_QUERY_KEYS.all)
          ?.isInvalidated);
    if (hasFailed) {
      toast.error(t("loadFailed"));
      retry();
      return;
    }

    // Every save replaces the whole list, so a missing or stale one would erase or revive stores.
    if (query.data === undefined || isStale) {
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

  return {
    keys,
    hasFailed,
    retry,
    isFavorite: (key: string) => keys.includes(key),
    toggle,
  };
}
