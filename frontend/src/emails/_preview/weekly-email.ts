import { CATALOGS, PREVIEW_LOCALE } from "@/emails/_preview/preview-props";
import type { WeeklyEmail } from "@/lib/weekly-email/sending/request-schema";
import { weeklyEmailFrom } from "@/lib/weekly-email/sending/weekly-email-copy";

const NEWS: Pick<WeeklyEmail, "offers" | "cards"> = {
  offers: [
    {
      productKey: "3850102101017",
      name: "Maslac Dukat",
      sizeAmount: 0.25,
      sizeUnit: "kg",
      usualCents: 289,
      priceDate: "2026-12-26",
      shops: [
        { chain: "konzum", avgCents: 229, lowestCents: 219 },
        { chain: "lidl", avgCents: 239, lowestCents: 239 },
      ],
    },
    {
      productKey: "3850104047039",
      name: "Kava Franck Jubilarna mljevena",
      sizeAmount: 0.4,
      sizeUnit: "kg",
      usualCents: 699,
      priceDate: "2026-12-26",
      shops: [{ chain: "konzum", avgCents: 549, lowestCents: 549 }],
    },
  ],
  cards: [{ cardName: "dm poklon kartica", expiresOn: "2026-12-31" }],
};

export function weeklyPreviewProps(locale = PREVIEW_LOCALE) {
  return weeklyEmailFrom(NEWS, {
    locale,
    messages: CATALOGS[locale],
    today: "2026-12-26",
    photos: new Map(),
    unsubscribeUrl: "https://pingai.eu/unsubscribe?token=preview",
  }).props;
}
