import { render } from "react-email";
import { describe, expect, it } from "vitest";

import WeeklyEmailTemplate from "@/emails/components/weekly-email";
import { CATALOGS } from "@/emails/_preview/preview-props";
import { LOCALES, type AppLocale } from "@/i18n/locales";
import { MOST_ROWS } from "@/lib/weekly-email/sending/choose-rows";
import type { WeeklyOffer } from "@/lib/weekly-email/sending/request-schema";
import { weeklyEmailFrom } from "@/lib/weekly-email/sending/weekly-email-copy";

const UNSUBSCRIBE = "https://pingai.example/unsubscribe?token=v1.a.b";
const PHOTO = "https://images.pingai.example/a.webp";

function offer(name: string, change: Partial<WeeklyOffer> = {}): WeeklyOffer {
  return {
    productKey: "3850102101017",
    name,
    sizeAmount: 0.25,
    sizeUnit: "kg",
    usualCents: 289,
    priceDate: "2026-12-26",
    shops: [{ chain: "konzum", avgCents: 219, lowestCents: 219 }],
    ...change,
  };
}

function card(cardName: string, expiresOn = "2026-12-31") {
  return { cardName, expiresOn };
}

function build(
  offers: WeeklyOffer[],
  cards: ReturnType<typeof card>[] = [],
  {
    locale = "hr" as AppLocale,
    photos = new Map<string, { url: string; needsCredit: boolean }>(),
  } = {},
) {
  const { subject, props } = weeklyEmailFrom(
    { offers, cards },
    {
      locale,
      messages: CATALOGS[locale],
      today: "2026-12-26",
      photos,
      unsubscribeUrl: UNSUBSCRIBE,
    },
  );

  return { subject, props, html: () => render(WeeklyEmailTemplate(props)) };
}

/** Intl puts a no-break space before the euro sign. */
function plain(text: string) {
  return text.replaceAll("\u00a0", " ");
}

describe("weeklyEmailFrom", () => {
  it.each([
    [
      "one product with its price",
      [offer("Maslac")],
      [],
      "Maslac: 2,19 €, obično 2,89 €",
    ],
    [
      "the biggest saving and how many more",
      [
        offer("Kruh", { usualCents: 230 }),
        offer("Maslac"),
        offer("Ulje", { usualCents: 225 }),
      ],
      [card("dm")],
      "Jeftinije ovaj tjedan: Maslac i još 2",
    ],
    ["a card", [], [card("dm")], "Uskoro istječe: dm"],
    [
      "the card that ends first",
      [],
      [card("dm"), card("Ikea", "2026-12-28")],
      "Uskoro istječu: Ikea i još 1",
    ],
  ])("names %s in the subject", (_, offers, cards, subject) => {
    expect(plain(build(offers, cards).subject)).toBe(subject);
  });

  it("says from where the shops of a chain differ, as the bell does", () => {
    const { props } = build([
      offer("Maslac", {
        shops: [{ chain: "konzum", avgCents: 229, lowestCents: 219 }],
      }),
    ]);

    expect(plain(props.shops[0].rows[0].price)).toBe("od 2,19 €");
    // Of the price shown, so the reader's own sum agrees.
    expect(plain(props.shops[0].rows[0].saved)).toBe("−24 %");
  });

  it("strikes the usual price through, and says it in words in plain text", async () => {
    const { props } = build([offer("Maslac")]);
    const html = plain(await render(WeeklyEmailTemplate(props)));
    const text = plain(
      await render(WeeklyEmailTemplate({ ...props, isText: true })),
    );

    expect(html).toContain("<s>2,89 €</s>");
    expect(html).toContain("−24 %");
    expect(html).toContain('aria-label="obično 2,89 €"');
    expect(text).toContain("obično 2,89 €");
    expect(text).not.toContain("<s>");
  });

  it("counts each product once, however many shops have it", () => {
    const { props } = build([
      offer("Maslac", {
        shops: [
          { chain: "konzum", avgCents: 219, lowestCents: 219 },
          { chain: "lidl", avgCents: 229, lowestCents: 229 },
        ],
      }),
    ]);

    expect(props.products).toBe("1 proizvod koji pratiš");
    expect(props.shops.map(({ logoUrl }) => logoUrl)).toEqual([
      expect.stringMatching(/^https?:\/\/.+\/store-chains\/konzum\.png$/),
      expect.stringMatching(/^https?:\/\/.+\/store-chains\/lidl\.png$/),
    ]);
  });

  it("lists twenty rows at most and counts the rest", () => {
    const many = Array.from({ length: 25 }, (_, n) =>
      offer(`Proizvod ${n}`, { productKey: String(n) }),
    );
    const { props } = build(many);

    expect(props.shops.flatMap(({ rows }) => rows)).toHaveLength(MOST_ROWS);
    expect(props.more).toBe("i još 5 u aplikaciji");
  });

  it("credits Open Food Facts only where its photo is shown", async () => {
    const key = "3850102101017";
    const ours = new Map([[key, { url: PHOTO, needsCredit: false }]]);
    const theirs = new Map([[key, { url: PHOTO, needsCredit: true }]]);

    const own = await build([offer("Maslac")], [], { photos: ours }).html();
    expect(own).toContain(PHOTO);
    expect(own).not.toContain("Open Food Facts");
    expect(
      await build([offer("Maslac")], [], { photos: theirs }).html(),
    ).toContain("Open Food Facts");
  });

  it("escapes a name that looks like code", async () => {
    const html = await build([offer("<b>Maslac</b> & kruh")]).html();

    expect(html).not.toContain("<b>Maslac");
    expect(html).toContain("&lt;b&gt;Maslac");
  });

  it("stays far below the size at which Gmail cuts an email", async () => {
    const many = Array.from({ length: 25 }, (_, n) =>
      offer("Maslinovo ulje ekstra djevičansko hladno prešano", {
        productKey: String(3850102101000 + n),
      }),
    );
    const photos = new Map(
      many.map(({ productKey }) => [
        productKey,
        { url: `${PHOTO}?${productKey}`, needsCredit: true },
      ]),
    );

    const html = await build(many, [], { photos }).html();
    expect(Buffer.byteLength(html)).toBeLessThan(60_000);
  });

  it.each(LOCALES)("reads whole in %s, with a way out", async (locale) => {
    const built = build(
      [offer("Maslac"), offer("Kruh", { productKey: "2" })],
      [card("dm")],
      { locale },
    );
    const html = await built.html();

    expect(html).toContain(`<html dir="ltr" lang="${locale}"`);
    expect(html).toMatch(new RegExp(`<body[^>]*lang="${locale}"`));
    expect(html).toContain(UNSUBSCRIBE);
    expect(built.subject + html).not.toMatch(
      /emails\.weekly|\{count|undefined/,
    );
  });
});
