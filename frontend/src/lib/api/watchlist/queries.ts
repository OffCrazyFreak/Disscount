import apiClient from "@/lib/api/api-base";
import {
  watchlistItemDtoSchema,
  type WatchlistItemRequest,
  type WatchlistItemDto,
} from "@/lib/api/types";

/** May answer another id when the product and type are already watched; the caller takes that id over. */
export async function putWatchlistItem(
  id: string,
  data: WatchlistItemRequest,
  signal?: AbortSignal,
): Promise<WatchlistItemDto> {
  const response = await apiClient.put<unknown>(`/api/watchlist/${id}`, data, {
    signal,
  });
  return watchlistItemDtoSchema.parse(response.data);
}

export async function getCurrentUserWatchlist(): Promise<WatchlistItemDto[]> {
  const response = await apiClient.get<unknown[]>("/api/watchlist/me");
  return response.data.map((item) => watchlistItemDtoSchema.parse(item));
}

export async function getWatchlistItemsByProductApiId(
  productApiId: string,
): Promise<WatchlistItemDto[]> {
  const response = await apiClient.get<unknown[]>(
    `/api/watchlist/product/${productApiId}`,
  );
  return response.data.map((item) => watchlistItemDtoSchema.parse(item));
}

export async function removeFromWatchlist(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.delete(`/api/watchlist/${id}`, { signal });
}
