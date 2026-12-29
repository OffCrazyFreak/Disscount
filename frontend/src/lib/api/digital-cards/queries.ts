import apiClient from "@/lib/api/api-base";
import { httpStatusError } from "@/lib/api/http-status-error";
import { backendProxyHeaders } from "@/lib/backend-proxy/contract/client-headers";
import {
  digitalCardDtoSchema,
  digitalCardRequestSchema,
  digitalCardsConfigSchema,
  type DigitalCardDto,
  type DigitalCardRequest,
  type DigitalCardsConfig,
} from "@/lib/api/types";

const CARDS_PATH = "/api/digital-cards";

export async function getMyDigitalCards(): Promise<DigitalCardDto[]> {
  const response = await apiClient.get<unknown[]>(`${CARDS_PATH}/me`);
  return response.data.map((item) => digitalCardDtoSchema.parse(item));
}

export async function getDigitalCardsConfig(): Promise<DigitalCardsConfig> {
  const response = await apiClient.get<unknown>(`${CARDS_PATH}/config`);
  return digitalCardsConfigSchema.parse(response.data);
}

/** Idempotent upsert: the client mints the id, so a replayed create is harmless. */
export async function saveDigitalCard(
  id: string,
  data: DigitalCardRequest,
  signal?: AbortSignal,
): Promise<DigitalCardDto> {
  const response = await apiClient.put<unknown>(
    `${CARDS_PATH}/${id}`,
    digitalCardRequestSchema.parse(data),
    { signal },
  );
  return digitalCardDtoSchema.parse(response.data);
}

export async function deleteDigitalCard(
  id: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.delete(`${CARDS_PATH}/${id}`, { signal });
}

export async function setDigitalCardPinned(
  id: string,
  pinned: boolean,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.put(`${CARDS_PATH}/${id}/pin`, { pinned }, { signal });
}

export async function setDigitalCardArchived(
  id: string,
  archived: boolean,
  signal?: AbortSignal,
): Promise<void> {
  await apiClient.put(`${CARDS_PATH}/${id}/archive`, { archived }, { signal });
}

/** `keepalive` outlives a backgrounded tab; axios cannot set it and a beacon lacks the proxy's headers. */
export async function postCardsUsed(
  entries: { id: string; usedAt: string }[],
  { keepalive = false }: { keepalive?: boolean } = {},
): Promise<void> {
  if (!keepalive) {
    await apiClient.post(`${CARDS_PATH}/used`, entries);
    return;
  }

  const response = await fetch(`${CARDS_PATH}/used`, {
    method: "POST",
    keepalive: true,
    headers: {
      "Content-Type": "application/json",
      ...backendProxyHeaders(),
    },
    body: JSON.stringify(entries),
  });
  if (!response.ok) {
    throw httpStatusError("Used flush failed", response.status);
  }
}
