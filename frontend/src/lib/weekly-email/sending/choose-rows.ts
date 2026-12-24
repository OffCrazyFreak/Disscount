import {
  groupByShop,
  type IShopOffers,
} from "@/lib/notifications/group-by-shop";
import type { WeeklyOffer } from "@/lib/weekly-email/sending/request-schema";

// Gmail cuts an email at about 102 KB and hides the unsubscribe link with the rest; 20 rows take about 37.
export const MOST_ROWS = 20;

interface IChosenRows {
  shops: IShopOffers<WeeklyOffer>[];
  /** Offers left out, a product in two shops counting twice as it would in the list. */
  hidden: number;
}

export function chooseRows(offers: WeeklyOffer[]): IChosenRows {
  const shops: IShopOffers<WeeklyOffer>[] = [];
  let room = MOST_ROWS;
  let hidden = 0;

  for (const shop of groupByShop(offers)) {
    const shown = shop.offers.slice(0, room);
    if (shown.length > 0) shops.push({ ...shop, offers: shown });

    room -= shown.length;
    hidden += shop.offers.length - shown.length;
  }

  return { shops, hidden };
}
