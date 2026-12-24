import apiClient from "@/lib/api/api-base";
import { bellSchema, type BellDto, type SeenRequest } from "@/lib/api/types";

export async function getBell(): Promise<BellDto> {
  const response = await apiClient.get<unknown>("/api/notifications/me");
  return bellSchema.parse(response.data);
}

export async function markSeen(data: SeenRequest): Promise<void> {
  await apiClient.put("/api/notifications/me/seen", data);
}
