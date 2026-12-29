import apiClient from "@/lib/api/api-base";
import {
  favoriteStoreDtoSchema,
  type BulkFavoriteStoreRequest,
  type FavoriteStoreDto,
} from "@/lib/api/types";

export async function getFavoriteStores(): Promise<FavoriteStoreDto[]> {
  const response = await apiClient.get<unknown[]>("/api/favorite-stores/me");
  return response.data.map((item) => favoriteStoreDtoSchema.parse(item));
}

export async function updateFavoriteStores(
  data: BulkFavoriteStoreRequest,
  signal?: AbortSignal,
): Promise<FavoriteStoreDto[]> {
  const response = await apiClient.put<unknown[]>(
    "/api/favorite-stores/bulk",
    data,
    { signal },
  );
  return response.data.map((item) => favoriteStoreDtoSchema.parse(item));
}
