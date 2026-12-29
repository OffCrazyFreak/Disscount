import { useUser } from "@/context/user-context";
import { useCurrentMinute } from "@/hooks/runtime/use-current-minute";
import { useBellQuery } from "@/lib/api/notifications/hooks";
import type { ExpiringCardDto } from "@/lib/api/types";
import { daysBetween, zagrebClock } from "@/lib/store-hours/zagreb-clock";

export interface IEndingCard extends ExpiringCardDto {
  /** 0 on its last day. */
  daysLeft: number;
}

/** Counted on the device, so a bell saved offline never shows yesterday's number or a card that ran out. */
export function withDaysLeft(
  cards: ExpiringCardDto[],
  now = new Date(),
): IEndingCard[] {
  const today = zagrebClock(now).date;

  return cards
    .map((card) => ({
      ...card,
      daysLeft: daysBetween(today, card.expiresOn),
    }))
    .filter((card) => card.daysLeft >= 0);
}

export function useExpiringCards(): IEndingCard[] {
  const { isAuthenticated } = useUser();
  const bell = useBellQuery({ enabled: isAuthenticated });
  // Passed on, so a bell left open past midnight counts the days again.
  const now = useCurrentMinute();

  return withDaysLeft(bell.data?.expiringCards ?? [], now ?? undefined);
}
