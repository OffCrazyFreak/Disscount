import { describe, expect, it, vi } from "vitest";

import { PIN_CORRECTIONS } from "../pin-corrections.js";
import { PIN_HOLDS } from "../pin-holds.js";
import { PIN_OVERRIDES } from "../pin-overrides.js";
import type { IStoreRow } from "../pin-repository.js";
import { applyPinLists } from "./apply-pin-lists.js";

function row(extra: Partial<IStoreRow> = {}): IStoreRow {
  return {
    chain: "stanic",
    code: "935",
    address: "Ilica 10",
    city: "Zagreb",
    zipcode: null,
    lat: 45.81,
    lon: 15.98,
    phone: null,
    pinSource: "chain_locator",
    pinAddress: "Ilica 10",
    lastAttemptAt: null,
    geoapifyMissedAt: null,
    ...extra,
  };
}

const NO_LISTS = {
  overrides: new Map(),
  holds: new Set<string>(),
  corrections: new Map(),
};

async function apply(
  stores: IStoreRow[],
  lists: Partial<typeof NO_LISTS> = {},
) {
  const writer = { save: vi.fn(), clearPin: vi.fn() };

  await applyPinLists(stores, writer, { ...NO_LISTS, ...lists });

  return writer;
}

describe("pin overrides", () => {
  const overrides = new Map([["stanic:935", { lat: 43.9423, lon: 15.4545 }]]);

  it("win over a pin a source found", async () => {
    const { save } = await apply([row()], { overrides });

    expect(save).toHaveBeenCalledWith(
      { chain: "stanic", code: "935", address: "Ilica 10" },
      { lat: 43.9423, lon: 15.4545, source: "manual", precision: "building" },
    );
  });

  it("are written once, not on every run", async () => {
    const pinned = row({ lat: 43.9423, lon: 15.4545, pinSource: "manual" });

    expect((await apply([pinned], { overrides })).save).not.toHaveBeenCalled();
  });

  it("repair swapped coordinates and skip a point outside Croatia", async () => {
    const swapped = new Map([["stanic:935", { lat: 15.4545, lon: 43.9423 }]]);
    const outside = new Map([["stanic:935", { lat: 48.2, lon: 16.37 }]]);

    expect(
      (await apply([row()], { overrides: swapped })).save,
    ).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lat: 43.9423, lon: 15.4545 }),
    );
    expect(
      (await apply([row()], { overrides: outside })).save,
    ).not.toHaveBeenCalled();
  });

  it.each([{ address: "Ilica 20" }, { city: "Samobor" }])(
    "clears a reviewed override after its store changes location",
    async (location) => {
      const checked = new Map([
        [
          "stanic:935",
          { address: "Ilica 10", city: "Zagreb", lat: 43.9423, lon: 15.4545 },
        ],
      ]);
      const relocated = row({
        ...location,
        lat: 43.9423,
        lon: 15.4545,
        pinSource: "manual",
      });
      const { clearPin, save } = await apply([relocated], {
        overrides: checked,
      });
      expect(save).not.toHaveBeenCalled();
      expect(clearPin).toHaveBeenCalledWith("stanic", "935");
    },
  );

  it("hand the store back to the sync once the entry is removed", async () => {
    const { clearPin } = await apply([row({ pinSource: "manual" })]);

    expect(clearPin).toHaveBeenCalledWith("stanic", "935");
  });

  // A held key hides the store, so an override left on hold would never show.
  it("never share a key with a hold on the shipped lists", () => {
    expect(
      [...PIN_OVERRIDES.keys()].filter((key) => PIN_HOLDS.has(key)),
    ).toEqual([]);
    expect(PIN_OVERRIDES.size).toBe(350);
  });

  it.each([
    ["BOŠNJACI 4", "F.B.T. LEAKOVIĆA 9-1", "Bošnjaci"],
    ["Slavonski Brod", "NASELJE A. HEBRANGA", "Blok 4"],
    ["TRNAVA", "TRNAVA BB", "Trnava"],
    ["VINOGORJE", "VINOGORSKA 2", "Brodsko Vinogorje"],
    ["VRBANJA 3", "LJUDEVITA POSAVSKOG 1", "Vrbanja"],
  ])(
    "pins Boso store %s using the price data's code",
    async (code, address, city) => {
      const writer = { save: vi.fn(), clearPin: vi.fn() };
      const store = row({
        chain: "boso",
        code,
        address,
        city,
        lat: null,
        lon: null,
        pinAddress: null,
        pinSource: null,
      });

      await applyPinLists([store], writer);

      expect(writer.save).toHaveBeenCalledExactlyOnceWith(
        { chain: "boso", code, address },
        expect.objectContaining({ source: "manual", precision: "building" }),
      );
    },
  );
});

it.each([
  ["bakmaz", "5901", "I. B. Mažuranić 10", "Zadar", 44.13305954, 15.22096788],
  ["boskovic", "3", "Krajiška 8", "Vinkovci", 45.2847581, 18.81080749],
  ["mueller", "5033", "Ulica 31/2", "Blato", 42.9381334, 16.7901269],
  ["ntl", "20210", "ZAGREBACKA 32", "Čađavica", 45.7433446, 17.8563565],
  ["ntl", "20566", "V.NAZORA 23", "Laslovo", 45.4140911, 18.6994472],
  [
    "robin",
    "37",
    "Ulica Braće Radić 6",
    "Koprivnica",
    46.16177476,
    16.83564716,
  ],
  ["tisak", "901550", "Trnsko 29", "Zagreb", 45.77221393, 15.9656453],
  ["trgovina-krk", "126421", "Zagrebacka 13", "Lekenik", 45.51611, 16.247058],
])(
  "pins the verified %s store %s",
  async (chain, code, address, city, lat, lon) => {
    const writer = { save: vi.fn(), clearPin: vi.fn() };
    const store = row({
      chain,
      code,
      address,
      city,
      lat: null,
      lon: null,
      pinAddress: null,
      pinSource: null,
    });

    await applyPinLists([store], writer);

    expect(writer.save).toHaveBeenCalledExactlyOnceWith(
      { chain, code, address },
      { lat, lon, source: "manual", precision: "building" },
    );
  },
);

it("corrects the upstream pin for Pivac in Blato", async () => {
  const address = "Trg dr. Franje Tuđmana 2";
  const store = row({
    chain: "pivac",
    code: "T129",
    address,
    city: "Blato",
    lat: 42.9439694,
    lon: 16.7942405,
    pinAddress: address,
    pinSource: "upstream",
  });
  const writer = { save: vi.fn(), clearPin: vi.fn() };

  await applyPinLists([store], writer);

  expect(writer.save).toHaveBeenCalledExactlyOnceWith(
    { chain: "pivac", code: "T129", address },
    { lat: 42.9383, lon: 16.79012, source: "manual", precision: "building" },
  );
});

describe("pin holds", () => {
  const holds = new Set(["stanic:935"]);

  it("take a saved pin off the map", async () => {
    expect((await apply([row()], { holds })).clearPin).toHaveBeenCalledWith(
      "stanic",
      "935",
    );
  });

  it("leave a store with no pin and other stores alone", async () => {
    const writer = await apply(
      [row({ lat: null, lon: null, pinSource: null }), row({ code: "10" })],
      { holds },
    );

    expect(writer.clearPin).not.toHaveBeenCalled();
    expect(writer.save).not.toHaveBeenCalled();
  });

  it("keeps the disputed Trgovina Krk pin in Sela hidden", async () => {
    const chain = "trgovina-krk";
    const { clearPin } = await apply(
      [row({ chain, code: "126150" }), row({ chain, code: "126421" })],
      { holds: PIN_HOLDS },
    );

    expect(clearPin.mock.calls).toEqual([[chain, "126150"]]);
  });

  it("ship 31 stores", () => {
    expect(PIN_HOLDS.size).toBe(31);
  });
});

describe("shipped pin overrides", () => {
  it("give the Split Ribola shops that shared one pin their own points", () => {
    const points = ["048", "049", "052", "056"].map((code) => {
      const { lat, lon } = PIN_OVERRIDES.get(`ribola:${code}`)!;

      return `${lat},${lon}`;
    });

    expect(new Set(points).size).toBe(4);
  });
});

describe("pin corrections", () => {
  const corrections = new Map([
    ["stanic:935", { address: "Ilica 10", lat: 45.7861, lon: 16.0304 }],
  ]);

  it("move a register pin to the verified place", async () => {
    const { save } = await apply([row({ pinSource: "dgu" })], { corrections });

    expect(save).toHaveBeenCalledWith(
      { chain: "stanic", code: "935", address: "Ilica 10" },
      { lat: 45.7861, lon: 16.0304, source: "dgu", precision: "building" },
    );
  });

  it("leave pins from other sources alone", async () => {
    expect(
      (await apply([row({ pinSource: "geoapify" })], { corrections })).save,
    ).not.toHaveBeenCalled();
  });

  it("stop applying once the chain changes the address", async () => {
    const moved = row({
      pinSource: "dgu",
      address: "Jankomir 33",
      pinAddress: "Jankomir 33",
    });

    expect((await apply([moved], { corrections })).save).not.toHaveBeenCalled();
  });

  it("ship only points inside Croatia", () => {
    for (const { lat, lon } of PIN_CORRECTIONS.values()) {
      expect(lat).toBeGreaterThan(42);
      expect(lon).toBeGreaterThan(13);
    }
    expect(PIN_CORRECTIONS.size).toBe(28);
  });
});

describe("a pin found for an address the chain has since changed", () => {
  it("comes off the map at once", async () => {
    const moved = row({ address: "Vukovarska 5", pinAddress: "Ilica 10" });

    expect((await apply([moved])).clearPin).toHaveBeenCalledWith(
      "stanic",
      "935",
    );
    expect((await apply([row()])).clearPin).not.toHaveBeenCalled();
  });

  it("never applies to a pin saved without an address", async () => {
    const old = row({ address: "Vukovarska 5", pinAddress: null });

    expect((await apply([old])).clearPin).not.toHaveBeenCalled();
  });
});
