import { afterEach, expect, it, vi } from "vitest";

import { trgovinaKrkHoursSource } from "./trgovina-krk-hours-source.js";

function card(
  code: string,
  address: string,
  point = false,
  slug = "prodavaonica",
) {
  return {
    lat: point ? "45.47" : "",
    lng: point ? "16.38" : "",
    link: `https://trgovina-krk.hr/prodavaonice/${slug}-${code}/`,
    adresa: address,
    "radno-vrijeme":
      "Pon, sri: 07:00 - 12:00<br>Uto, čet, pet, sub: 07:00 - 14:00",
    radnox: "",
    neradna_nedjelja: "",
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("reads Krk hours without a pin and withdraws a closure when a working Sunday has unreadable hours", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-25T10:00:00Z"));
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            ...card(
              "111019",
              "Draga Bašćanska 239, 51522 Draga Bašćanska",
              false,
              "market-draga-bascanska",
            ),
            lat: "unknown",
            neradna_nedjelja: "1",
            radnox: "Radno vrijeme nije objavljeno",
          },
        ]),
      ),
    ),
  );

  const [hours] = await trgovinaKrkHoursSource.fetchHours(
    new AbortController().signal,
    new Set(["111019"]),
    [
      {
        chain: "trgovina-krk",
        code: "111019",
        address: "Draga Bašćanska 239",
        city: "Baška",
        zipcode: "51523",
      },
    ],
  );

  expect(hours?.code).toBe("111019");
  expect(hours?.lat).toBeUndefined();
  expect(hours?.hours.dated).toEqual([]);
  expect(hours?.hours.withdrawnDates).toEqual(["2026-12-27"]);
  expect(trgovinaKrkHoursSource.datedInOverlay).toBe(true);
  expect(hours?.hours.weekly).toEqual([
    [{ opens: "07:00", closes: "12:00" }],
    [{ opens: "07:00", closes: "14:00" }],
    [{ opens: "07:00", closes: "12:00" }],
    [{ opens: "07:00", closes: "14:00" }],
    [{ opens: "07:00", closes: "14:00" }],
    [{ opens: "07:00", closes: "14:00" }],
    null,
  ]);
});

it("does not use a conflicting or repeated Krk code to assign hours", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          card("126421", "Zagrebačka 33, Žažina"),
          card("126150", "Sisačka 173, Sela", true),
          {
            link: "https://trgovina-krk.hr/prodavaonice/prodavaonica-126150-2/",
          },
        ]),
      ),
    ),
  );

  const records = await trgovinaKrkHoursSource.fetchHours(
    new AbortController().signal,
    new Set(["126421", "126150"]),
    [
      {
        chain: "trgovina-krk",
        code: "126421",
        address: "Zagrebačka 13",
        city: "Lekenik",
        zipcode: null,
      },
      {
        chain: "trgovina-krk",
        code: "126150",
        address: "Sisačka 173",
        city: "Sela",
        zipcode: null,
      },
    ],
  );

  expect(records).toHaveLength(1);
  expect(records[0]?.address).toBe("Sisačka 173");
  expect(records[0]?.code).toBeUndefined();
  expect(records[0]?.hours.dated).toEqual([
    { date: expect.any(String), ranges: [] },
  ]);
});
