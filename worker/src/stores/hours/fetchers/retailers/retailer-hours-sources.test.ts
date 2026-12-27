import { afterEach, describe, expect, it, vi } from "vitest";

import { bipaHoursSource } from "./bipa-hours-source.js";
import {
  djeloHoursSource,
  djeloVodiceHoursSource,
} from "./djelo-hours-sources.js";
import { inovineHoursSource } from "./inovine-hours-source.js";
import { petCentarHoursSource } from "./pet-centar-hours-source.js";
import { pivacHoursSource } from "./pivac-hours-source.js";

const signal = new AbortController().signal;
const codes = new Set<string>();

function orderedResponses(...bodies: string[]) {
  const fetcher = vi.fn<typeof fetch>();
  for (const body of bodies) fetcher.mockResolvedValueOnce(new Response(body));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("retailer opening hours sources", () => {
  it("keeps Bipa's holiday row separate and rejects a malformed regular time", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T10:00:00Z"));
    orderedResponses(`<div class="entry-list__entries-col marker" data-lat="45.8" data-lng="16.03">
      <article><address>Ulica Dubrava 47<br>10000 Zagreb</address><ul>
      <li><span>pon \u2013 pet:</span>8:00-21:00</li><li><span>sub:</span>8:00-21r45:00</li>
      <li><span>pet (01.01.):</span>Ne radi</li></ul></article></div>`);
    const [branch] = await bipaHoursSource.fetchHours(signal, codes);
    expect(branch?.hours.weekly[4]).toEqual([
      { opens: "08:00", closes: "21:00" },
    ]);
    expect(branch?.hours.weekly[5]).toBeNull();
    expect(branch?.hours.dated).toEqual([{ date: "2027-01-01", ranges: [] }]);
  });

  it("reads iNovine split shifts and keeps Sunday unknown", async () => {
    const fetcher = orderedResponses(
      '<script>var ASL_REMOTE = {"nonce":"example123"};</script>',
      JSON.stringify([
        {
          title: "Prodajno mjesto 103",
          street: "Ilica 5",
          city: "Zagreb",
          open_hours: JSON.stringify({
            mon: ["07:00 - 12:00", "16:00 - 21:00"],
            tue: "0",
            wed: "1",
            sun: ["07:00 - 12:00"],
          }),
        },
        { title: "Prodajno mjesto 104", open_hours: "invalid" },
      ]),
    );
    const records = await inovineHoursSource.fetchHours(signal, codes);
    expect(records).toHaveLength(1);
    const [branch] = records;
    expect(branch?.code).toBe("103");
    expect(branch?.hours.weekly).toEqual([
      [
        { opens: "07:00", closes: "12:00" },
        { opens: "16:00", closes: "21:00" },
      ],
      [],
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(fetcher.mock.calls[1]?.[1]?.method).toBe("POST");
  });

  it("reads a Pet Centar dated Sunday and postal codes separated by a comma", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
    orderedResponses(`<script>window.stores = [{
      name: "Dubrovnik",
      address: "Obala Ivana Pavla II 15, 20000, Dubrovnik",
      radnoVreme: "Ponedjeljak\u2013subota 8\u201321, nedjeljom zatvoreno.",
      location: { lat: 42.661, lng: 18.084 },
      handle: "dubrovnik",
      data: {"default_sunday_hours":{"open":"09:00","close":"15:00"},"working_sundays":[{"date":"2026-12-27"}]}
      }];</script>`);
    const [branch] = await petCentarHoursSource.fetchHours(signal, codes);
    expect(branch).toMatchObject({
      address: "Obala Ivana Pavla II 15",
      city: "Dubrovnik",
      zipcode: "20000",
    });
    expect(branch?.hours.weekly[6]).toBeNull();
    expect(branch?.hours.dated).toEqual([
      { date: "2026-12-27", ranges: [{ opens: "09:00", closes: "15:00" }] },
    ]);
  });

  it("closes an unlisted Sunday in a valid Pet Centar calendar year", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
    orderedResponses(`<script>window.stores = [{
      name: "Dubrovnik",
      address: "Obala Ivana Pavla II 15, 20000 Dubrovnik",
      radnoVreme: "Ponedjeljak\u2013subota 8\u201321, nedjeljom zatvoreno.",
      location: { lat: 42.661, lng: 18.084 },
      data: {"default_sunday_hours":{"open":"09:00","close":"15:00"},"working_sundays":[{"date":"2026-12-13"},{"date":"2026-12-27"}]}
      }];</script>`);
    const [branch] = await petCentarHoursSource.fetchHours(signal, codes);
    expect(branch?.hours.dated).toContainEqual({
      date: "2026-12-20",
      ranges: [],
    });
    expect(branch?.hours.dated).not.toContainEqual({
      date: "2027-01-03",
      ranges: [],
    });
  });

  it.each([
    [
      '"working_sundays":[]',
      [
        { date: "2026-12-27", ranges: [] },
        { date: "2027-01-03", ranges: [] },
      ],
    ],
    ['"default_sunday_hours":null', []],
    ['"working_sundays":[{"date":"unreadable"}]', []],
  ])(
    "distinguishes a withdrawn Pet Centar calendar from missing data (%s)",
    async (calendar, expected) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-25T12:00:00Z"));
      orderedResponses(`<script>window.stores = [{
      address: "Obala Ivana Pavla II 15, 20000 Dubrovnik",
      radnoVreme: "Ponedjeljak-subota 8-21, nedjeljom zatvoreno.",
      location: { lat: 42.661, lng: 18.084 },
      data: {${calendar}}
      }];</script>`);
      const [branch] = await petCentarHoursSource.fetchHours(signal, codes);
      expect(branch?.hours.dated).toEqual(expected);
    },
  );

  function pivacCard(address: string, schedule: string, contact = "") {
    return `<div data-views-row-index="0" data-lat="43.05" data-lng="17.54">
      <div class="address">${address}</div>
      <div class="working-hours"><div class="value">${schedule}</div></div>
      ${contact}</div>`;
  }

  it("withholds conflicting Pivac schedules despite whitespace before the postcode", async () => {
    orderedResponses(
      "<main>" +
        pivacCard(
          "Obala Stjepana Radića 103, 20344 Komin",
          "pon-sub: 06:30-14:00",
        ) +
        pivacCard(
          "Obala Stjepana Radića 103<br>, 20344 Komin",
          "pon-sub: 07:00-14:00",
        ),
    );
    expect(await pivacHoursSource.fetchHours(signal, codes)).toEqual([]);
  });

  it("reads Pivac's grouped Friday and Saturday hours", async () => {
    orderedResponses(
      "<main>" +
        pivacCard(
          "Zrinski trg 11, 51262 Kraljevica",
          "pon-čet: 07:00-20:00 h<br>pet i sub: 07:00-14:00 h",
        ),
    );
    const [branch] = await pivacHoursSource.fetchHours(signal, codes);
    expect(branch?.hours.weekly.slice(4)).toEqual([
      [{ opens: "07:00", closes: "14:00" }],
      [{ opens: "07:00", closes: "14:00" }],
      null,
    ]);
  });

  it("uses the verified Blato contact to identify the schedule without the old pin", async () => {
    const contact = '<a href="tel:0914644776">0914644776</a>';
    const card = pivacCard(
      "Ulica br.1/11, 20271, Blato",
      "pon-sub: 07:00-20:00",
      contact,
    );
    const branch = {
      chain: "pivac",
      code: "T129",
      address: "Trg dr. Franje Tuđmana 2",
      city: "Blato",
      zipcode: "20271",
    };
    orderedResponses(
      "<main>" + card,
      "<main>" + card,
      "<main>" +
        card +
        pivacCard("Druga 3, 20271 Blato", "pon-sub: 09:00-20:00", contact),
    );

    const [matched] = await pivacHoursSource.fetchHours(signal, codes, [
      branch,
    ]);
    expect(matched).toMatchObject({
      code: "T129",
      hours: {
        weekly: [...Array(6).fill([{ opens: "07:00", closes: "20:00" }]), null],
      },
    });
    expect(matched?.lat).toBeUndefined();
    expect(matched?.lon).toBeUndefined();

    const [moved] = await pivacHoursSource.fetchHours(signal, codes, [
      { ...branch, address: "Nova ulica 8" },
    ]);
    expect(moved?.code).toBeUndefined();
    const ambiguous = await pivacHoursSource.fetchHours(signal, codes, [
      branch,
    ]);
    expect(ambiguous.map((record) => record.code)).toEqual([
      undefined,
      undefined,
    ]);
  });

  it("keeps the two Djelo retailers' branch numbers in separate sources", async () => {
    const fetcher = orderedResponses(
      '<script>var ASL_REMOTE = {"nonce":"example123"};</script>',
      JSON.stringify([
        {
          title: "D-07 BILICE",
          street: "Bilice 1",
          city: "Bilice",
          open_hours: '{"mon":["08:00-20:00"]}',
        },
      ]),
      '<article class="store-card"><span>DJELO 7</span><h2>Konjevrate</h2><p>Uz cestu 44</p><div class="store-hours"><span>Ponedjeljak \u2013 subota</span><strong>07:00\u201320:00</strong></div></article>',
    );
    const [djelo] = await djeloHoursSource.fetchHours(signal, codes);
    const [vodice] = await djeloVodiceHoursSource.fetchHours(signal, codes);
    expect(djelo).toMatchObject({ code: "02007", city: "Bilice" });
    expect(vodice).toMatchObject({ code: "02007", city: "Konjevrate" });
    expect(fetcher.mock.calls[0]?.[0]).toBe("https://djelo.hr/prodavaonice/");
    expect(fetcher.mock.calls[2]?.[0]).toBe(
      "https://djelo-vodice.hr/?page=stores",
    );
  });
});
