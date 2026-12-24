import { describe, expect, it } from "vitest";

import { composeMessage, type IOfferNews } from "./compose-message.js";
import { PUSH_LOCALES } from "./push-texts.js";

const TODAY = "2026-12-24";

function offer(
  name: string,
  shops: Record<string, number>,
  overrides: Partial<IOfferNews> = {},
): IOfferNews {
  return {
    name,
    sizeAmount: 0.25,
    sizeUnit: "kg",
    usualCents: 289,
    priceDate: TODAY,
    shops: Object.entries(shops).map(([chain, cents]) => ({
      chain,
      avgCents: cents,
      lowestCents: cents,
    })),
    ...overrides,
  };
}

const butter = offer("Maslac Dukat", { konzum: 219, lidl: 225 });
const card = { cardName: "Poklon kartica dm", expiresOn: "2026-12-31" };

// Intl puts a no-break space before the euro sign.
function shown(...news: Parameters<typeof composeMessage>) {
  const { title, body } = composeMessage(...news);
  return [title, body].map((text) => text.replaceAll("\u00a0", " "));
}

describe("composeMessage", () => {
  it("names one product, its cheapest shop, today's price and the usual one", () => {
    expect(shown({ offers: [butter], cards: [] }, "hr", TODAY)).toEqual([
      "Maslac Dukat 250 g",
      "Konzum 2,19 €, obično 2,89 €",
    ]);
  });

  it("says from when the chain's stores differ, and whose day the prices are when not today's", () => {
    const yesterday = offer(
      "Mlijeko",
      {},
      {
        sizeAmount: 1,
        sizeUnit: "l",
        priceDate: "2026-12-23",
        shops: [{ chain: "spar", avgCents: 105, lowestCents: 99 }],
      },
    );

    expect(shown({ offers: [yesterday], cards: [] }, "hr", TODAY)).toEqual([
      "Mlijeko 1 l",
      "Spar od 0,99 €, obično 2,89 €, cijene od 23.12.2026.",
    ]);
  });

  it("puts the biggest saving first and counts the products of each shop", () => {
    const offers = [
      offer("Kava", { lidl: 260, konzum: 270 }),
      butter,
      offer("Ulje", { spar: 280, konzum: 281 }),
    ];

    expect(shown({ offers, cards: [] }, "hr", TODAY)).toEqual([
      "Maslac Dukat 250 g i još 2",
      "Konzum 3, Lidl 2, Spar 1",
    ]);
  });

  it("names at most three ending cards beside a product", () => {
    const cards = Array.from({ length: 40 }, () => card);
    const [, body] = shown({ offers: [butter], cards }, "hr", TODAY);

    expect(body!.split("\n")).toHaveLength(4);
  });

  it("adds an ending card as a line of its own, or sends it alone", () => {
    expect(shown({ offers: [butter], cards: [card] }, "hr", TODAY)[1]).toBe(
      "Konzum 2,19 €, obično 2,89 €\nPoklon kartica dm vrijedi do 31.12.2026.",
    );
    expect(shown({ offers: [], cards: [card] }, "hr", TODAY)).toEqual([
      "Poklon kartica dm",
      "Vrijedi do 31.12.2026., još 7 dana",
    ]);
    expect(
      shown(
        { offers: [], cards: [{ ...card, expiresOn: TODAY }] },
        "hr",
        TODAY,
      )[1],
    ).toBe("Vrijedi samo još danas");
  });

  it("speaks every language of the app", () => {
    const said = PUSH_LOCALES.map((locale) => [
      ...shown({ offers: [butter, butter], cards: [] }, locale, TODAY),
      shown({ offers: [butter], cards: [] }, locale, TODAY)[1],
      shown(
        { offers: [], cards: [{ ...card, expiresOn: "2026-12-26" }] },
        locale,
        TODAY,
      )[1],
    ]);

    expect(said).toMatchInlineSnapshot(`
      [
        [
          "Maslac Dukat 250 g i još 1",
          "Konzum 2, Lidl 2",
          "Konzum 2,19 €, obično 2,89 €",
          "Vrijedi do 26.12.2026., još 2 dana",
        ],
        [
          "Maslac Dukat 250 g and 1 more",
          "Konzum 2, Lidl 2",
          "Konzum €2.19, usually €2.89",
          "Valid until 26/12/2026, 2 more days",
        ],
        [
          "Maslac Dukat 250 g e un altro",
          "Konzum 2, Lidl 2",
          "Konzum 2,19 €, di solito 2,89 €",
          "Valida fino al 26/12/2026, ancora 2 giorni",
        ],
        [
          "Maslac Dukat 250 g in še 1",
          "Konzum 2, Lidl 2",
          "Konzum 2,19 €, običajno 2,89 €",
          "Velja do 26.12.2026, še 2 dneva",
        ],
        [
          "Maslac Dukat 250 g und 1 weiteres",
          "Konzum 2, Lidl 2",
          "Konzum 2,19 €, sonst 2,89 €",
          "Gültig bis 26.12.2026, noch 2 Tage",
        ],
      ]
    `);
  });
});
