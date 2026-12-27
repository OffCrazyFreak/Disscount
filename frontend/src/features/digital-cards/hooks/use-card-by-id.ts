"use client";

import { digitalCardService } from "@/lib/api";

export interface ICardLoadState {
  loading: boolean;
  hasFailed: boolean;
  notFound: boolean;
}

const READY: ICardLoadState = {
  loading: false,
  hasFailed: false,
  notFound: false,
};

/** Without an id nothing is asked for and nothing is missing. */
export function useCardById(id: string | undefined) {
  // Cards have no by-id read in the UI; the user's list covers cold deep links too.
  const cardsQuery = digitalCardService.useGetMyDigitalCards({
    enabled: id !== undefined,
  });
  const card = id
    ? (cardsQuery.data?.find((item) => item.id === id) ?? null)
    : null;

  if (!id || card) return { card, loadState: READY };

  // An older saved wallet may lack a card made on another device, so only a fresh answer can rule it out.
  const hasFailed = cardsQuery.isError || cardsQuery.isPaused;
  const loading = !hasFailed && (cardsQuery.isPending || cardsQuery.isFetching);
  const loadState: ICardLoadState = {
    loading,
    hasFailed,
    notFound: !loading && !hasFailed,
  };

  return { card, loadState };
}
