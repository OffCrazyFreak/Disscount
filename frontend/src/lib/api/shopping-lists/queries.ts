import apiClient from "@/lib/api/api-base";
import {
  shoppingListDtoSchema,
  shoppingListItemDtoSchema,
  type ShoppingListCopyRequest,
  type ShoppingListPatchRequest,
  type ShoppingListRequest,
  type ShoppingListDto,
  type ShoppingListItemPatchRequest,
  type ShoppingListItemRequest,
  type ShoppingListItemDto,
} from "@/lib/api/types";

export async function createShoppingList(
  data: ShoppingListRequest,
): Promise<ShoppingListDto> {
  const response = await apiClient.post<unknown>("/api/shopping-lists", data);
  return shoppingListDtoSchema.parse(response.data);
}

export async function getCurrentUserShoppingLists(): Promise<
  ShoppingListDto[]
> {
  const response = await apiClient.get<unknown[]>("/api/shopping-lists/me");
  return response.data.map((item) => shoppingListDtoSchema.parse(item));
}

export async function getShoppingListById(
  id: string,
): Promise<ShoppingListDto> {
  const response = await apiClient.get<unknown>(`/api/shopping-lists/${id}`);
  return shoppingListDtoSchema.parse(response.data);
}

/** Creates the list under a device-made id, or updates it, so a resend lands once. */
export async function updateShoppingList(
  id: string,
  data: ShoppingListRequest,
  signal?: AbortSignal,
): Promise<ShoppingListDto> {
  const response = await apiClient.put<unknown>(
    `/api/shopping-lists/${id}`,
    data,
    { signal },
  );
  return shoppingListDtoSchema.parse(response.data);
}

export async function patchShoppingList(
  id: string,
  data: ShoppingListPatchRequest,
  signal?: AbortSignal,
): Promise<ShoppingListDto> {
  const response = await apiClient.patch<unknown>(
    `/api/shopping-lists/${id}`,
    data,
    { signal },
  );
  return shoppingListDtoSchema.parse(response.data);
}

export async function deleteShoppingList(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.delete(`/api/shopping-lists/${id}`, { signal });
}

export async function addItemToShoppingList(
  listId: string,
  data: ShoppingListItemRequest,
): Promise<ShoppingListItemDto> {
  const response = await apiClient.post<unknown>(
    `/api/shopping-lists/${listId}/items`,
    data,
  );
  return shoppingListItemDtoSchema.parse(response.data);
}

/** Creates the item under a device-made id with the amount as sent, or replaces it. */
export async function updateShoppingListItem(
  listId: string,
  itemId: string,
  data: ShoppingListItemRequest,
  signal?: AbortSignal,
): Promise<ShoppingListItemDto> {
  const response = await apiClient.put<unknown>(
    `/api/shopping-lists/${listId}/items/${itemId}`,
    data,
    { signal },
  );
  return shoppingListItemDtoSchema.parse(response.data);
}

/** Sends only the changed fields, so a tick cannot undo someone else's rename. */
export async function patchShoppingListItem(
  listId: string,
  itemId: string,
  data: ShoppingListItemPatchRequest,
  signal?: AbortSignal,
): Promise<ShoppingListItemDto> {
  const response = await apiClient.patch<unknown>(
    `/api/shopping-lists/${listId}/items/${itemId}`,
    data,
    { signal },
  );
  return shoppingListItemDtoSchema.parse(response.data);
}

export async function deleteShoppingListItem(
  listId: string,
  itemId: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.delete(`/api/shopping-lists/${listId}/items/${itemId}`, {
    signal,
  });
}

/** One request, one transaction: the copy and its items commit together or not at all. */
export async function copyShoppingList(
  id: string,
  data: ShoppingListCopyRequest,
): Promise<ShoppingListDto> {
  const response = await apiClient.post<unknown>(
    `/api/shopping-lists/${id}/copy`,
    data,
  );
  return shoppingListDtoSchema.parse(response.data);
}

export async function getAllUserShoppingListItems(): Promise<
  ShoppingListItemDto[]
> {
  const response = await apiClient.get<unknown[]>("/api/shopping-lists/items");
  return response.data.map((item) => shoppingListItemDtoSchema.parse(item));
}
