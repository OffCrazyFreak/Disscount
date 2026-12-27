"use client";

import { digitalCardService } from "@/lib/api";
import { hasLoadFailed } from "@/lib/load-state/has-load-failed";

export interface IEditCardLoadState {
  loading: boolean;
  hasFailed: boolean;
  notFound: boolean;
}

const READY: IEditCardLoadState = {
  loading: false,
  hasFailed: false,
  notFound: false,
};

export function useEditCard(isEdit: boolean, id: string | undefined) {
  // Cards have no by-id read in the UI; the user's list covers cold deep links too.
  const cardsQuery = digitalCardService.useGetMyDigitalCards({
    enabled: isEdit,
  });
  const card = isEdit
    ? (cardsQuery.data?.find((item) => item.id === id) ?? null)
    : null;

  if (!isEdit || card) return { card, loadState: READY };

  const hasFailed = hasLoadFailed(cardsQuery);
  const loadState: IEditCardLoadState = {
    loading: cardsQuery.isPending && !hasFailed,
    hasFailed,
    notFound: !cardsQuery.isPending && !hasFailed,
  };

  return { card, loadState };
}
