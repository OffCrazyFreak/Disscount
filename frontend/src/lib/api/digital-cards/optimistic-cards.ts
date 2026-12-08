import type { DigitalCardDto, DigitalCardRequest } from "@/lib/api/types";

/** Zone-less UTC, the same shape the server writes, so parseServerDate reads it back. */
export function zonelessNow(): string {
  return new Date().toISOString().replace("Z", "");
}

function cardFromRequest(
  id: string,
  data: DigitalCardRequest,
  existing: DigitalCardDto | undefined,
  now: string,
): DigitalCardDto {
  return {
    pinnedAt: null,
    lastUsedAt: null,
    archivedAt: null,
    photos: [],
    ...existing,
    id,
    cardName: data.cardName,
    cardType: data.cardType,
    storeName: data.storeName,
    chainCode: data.chainCode ?? null,
    codeValue: data.codeValue,
    barcodeValue: data.barcodeValue ?? null,
    codeType: data.codeType,
    cardColor: data.cardColor,
    note: data.note ?? null,
    validFrom: data.validFrom ?? null,
    expiresOn: data.expiresOn ?? null,
    balance: data.balance ?? null,
    balanceUnit: data.balanceUnit ?? null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

/** `now` is fixed by the caller, so layering the same queued save twice gives the same card. */
export function upsertCard(
  cards: DigitalCardDto[],
  id: string,
  data: DigitalCardRequest,
  now: string = zonelessNow(),
): DigitalCardDto[] {
  const existing = cards.find((card) => card.id === id);
  const next = cardFromRequest(id, data, existing, now);

  return existing
    ? cards.map((card) => (card.id === id ? next : card))
    : [next, ...cards];
}

export function updateCard(
  cards: DigitalCardDto[],
  id: string,
  patch: Partial<DigitalCardDto>,
): DigitalCardDto[] {
  return cards.map((card) => (card.id === id ? { ...card, ...patch } : card));
}
