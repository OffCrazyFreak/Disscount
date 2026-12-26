import { createElement, Fragment, type ReactNode } from "react";
import { createTranslator } from "next-intl";
import { Link } from "react-email";

import type { IWeeklyEmailProps } from "@/emails/components/weekly-email";
import { formatLocale } from "@/i18n/formatting";
import type { AppLocale } from "@/i18n/locales";
import { localePath } from "@/i18n/locale-path";
import type hrMessages from "@/i18n/messages/hr";
import { appUrl } from "@/lib/env";
import {
  savedPercent,
  type IShopOffer,
} from "@/lib/notifications/group-by-shop";
import { daysBetween } from "@/lib/store-hours/zagreb-clock";
import { chooseRows } from "@/lib/weekly-email/sending/choose-rows";
import type { IEmailPhoto } from "@/lib/weekly-email/sending/find-photos";
import type {
  WeeklyEmail,
  WeeklyOffer,
} from "@/lib/weekly-email/sending/request-schema";
import { getChainLabel } from "@/utils/format/labels";
import { formatDate, formatQuantity } from "@/utils/format/strings";
import { isWellFormedProductId } from "@/utils/links/product-id";
import { productPageUrl } from "@/utils/links/product-links";
import { formatPrice } from "@/utils/price/price";

const SETTINGS = "/?modal=settings/obavijesti";
const PHOTO_SOURCE = "https://world.openfoodfacts.org";
const PHOTO_LICENCE = "https://creativecommons.org/licenses/by-sa/3.0/";

interface IWeeklyEmailContext {
  locale: AppLocale;
  messages: typeof hrMessages;
  /** Today in Croatia, which the cards count their days from. */
  today: string;
  photos: Map<string, IEmailPhoto>;
  unsubscribeUrl: string;
}

function linkTo(href: string) {
  return function renderLink(chunks: ReactNode) {
    return createElement(
      Link,
      { href, className: "text-gray-700 underline" },
      chunks,
    );
  };
}

/** Synchronous, so the react-email preview can build it from the catalogs. */
export function weeklyEmailFrom(
  { offers, cards }: Pick<WeeklyEmail, "offers" | "cards">,
  { locale, messages, today, photos, unsubscribeUrl }: IWeeklyEmailContext,
): { subject: string; props: IWeeklyEmailProps } {
  const t = createTranslator({ locale, messages, namespace: "emails.weekly" });
  const tCommon = createTranslator({ locale, messages, namespace: "common" });

  const percent = new Intl.NumberFormat(formatLocale(locale), {
    style: "percent",
  });

  function money(cents: number) {
    return formatPrice(cents / 100, locale);
  }

  /** As in the bell: the cheapest store's price, with "from" when the chain's stores differ. */
  function textsOf({ drop, price }: IShopOffer<WeeklyOffer>) {
    const lowest = money(price.lowestCents);

    return {
      price:
        price.lowestCents < price.avgCents
          ? tCommon("shopPrice.from", { price: lowest })
          : lowest,
      usual: tCommon("shopPrice.usual", { price: money(drop.usualCents) }),
      usualPrice: money(drop.usualCents),
      saved: percent.format(
        -savedPercent(drop.usualCents, price.lowestCents) / 100,
      ),
    };
  }

  function sizeOf({ sizeAmount, sizeUnit }: WeeklyOffer) {
    const amount = formatQuantity(sizeAmount?.toString());

    return amount && sizeUnit ? `${amount}${sizeUnit}` : null;
  }

  function untilOf(expiresOn: string) {
    return tCommon("notifications.cardUntil", {
      days: daysBetween(today, expiresOn),
      date: formatDate(expiresOn, locale),
    });
  }

  const { shops, hidden } = chooseRows(offers);
  const [best] = shops
    .flatMap((shop) => shop.offers)
    .toSorted(
      (a, b) =>
        savedPercent(b.drop.usualCents, b.price.avgCents) -
        savedPercent(a.drop.usualCents, a.price.avgCents),
    );

  const isCredited = shops.some(({ offers: inShop }) =>
    inShop.some(({ drop }) => photos.get(drop.productKey)?.needsCredit),
  );

  function rowOf(offer: IShopOffer<WeeklyOffer>) {
    const { productKey, name } = offer.drop;

    return {
      id: productKey,
      name,
      size: sizeOf(offer.drop),
      ...textsOf(offer),
      href: isWellFormedProductId(productKey)
        ? productPageUrl(productKey, locale)
        : null,
      photoUrl: photos.get(productKey)?.url ?? null,
    };
  }

  const [soonest, ...laterCards] = cards.toSorted((a, b) =>
    a.expiresOn.localeCompare(b.expiresOn),
  );

  function subject() {
    if (!best) {
      return laterCards.length > 0
        ? t("subjectCards", {
            card: soonest.cardName,
            count: laterCards.length,
          })
        : t("subjectCard", { card: soonest.cardName });
    }

    const product = best.drop.name;

    return offers.length > 1
      ? t("subjectOffers", { product, count: offers.length - 1 })
      : t("subjectOffer", { product, ...textsOf(best) });
  }

  const credit = t.rich("photoCredit", {
    source: linkTo(PHOTO_SOURCE),
    licence: linkTo(PHOTO_LICENCE),
  });
  const footer = [
    t("reason"),
    t.rich("links", {
      off: linkTo(unsubscribeUrl),
      day: linkTo(`${appUrl()}${localePath(locale, SETTINGS)}`),
    }),
    ...(isCredited ? [credit] : []),
  ].flatMap((line, index) => [
    createElement("br", { key: `break-${index}` }),
    createElement(Fragment, { key: `line-${index}` }, line),
  ]);

  return {
    subject: subject(),
    props: {
      locale,
      preview: best
        ? t("preview", {
            shop: getChainLabel(best.price.chain),
            product: best.drop.name,
            ...textsOf(best),
          })
        : untilOf(soonest.expiresOn),
      heading: tCommon(
        best ? "notifications.title" : "notifications.cardsTitle",
      ),
      products: best ? t("products", { count: offers.length }) : null,
      pricesOf: best
        ? t("pricesOf", { date: formatDate(best.drop.priceDate, locale) })
        : null,
      shops: shops.map(({ chain, offers: inShop }) => ({
        name: getChainLabel(chain),
        logoUrl: `${appUrl()}/store-chains/${chain}.png`,
        rows: inShop.map(rowOf),
      })),
      more: hidden > 0 ? t("more", { count: hidden }) : null,
      cardsHeading: tCommon("notifications.cardsTitle"),
      cards: [soonest, ...laterCards]
        .filter(Boolean)
        .map(({ cardName, expiresOn }, index) => ({
          id: String(index),
          name: cardName,
          until: untilOf(expiresOn),
        })),
      buttonLabel: t("button"),
      buttonUrl: `${appUrl()}${localePath(locale, "/")}`,
      // Without the break before the first line.
      footer: footer.slice(1),
    },
  };
}
