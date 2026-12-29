import { afterEach, describe, expect, it, vi } from "vitest";

import { inaHoursSource } from "./ina-hours-source.js";
import { petrolHoursSource } from "./petrol-hours-source.js";
import { tifonHoursSource } from "./tifon-hours-source.js";

vi.mock("../../../http.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../http.js")>()),
  delay: vi.fn(),
}));

const signal = new AbortController().signal;

function orderedResponses(...bodies: string[]) {
  const fetcher = vi.fn<typeof fetch>();
  for (const body of bodies) fetcher.mockResolvedValueOnce(new Response(body));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("fuel station hours sources", () => {
  it("reads INA's dated holiday hours from a seasonal row and visits only priced stations", async () => {
    const pageUrl = "https://www.ina.hr/station/cres-marina/";
    const locations = [
      {
        address: "Obala sv. Benedikta 1",
        city: "Cres",
        lat: 44.95,
        lng: 14.41,
        url: pageUrl,
      },
      {
        address: "Ilica 5",
        city: "Zagreb",
        lat: 45.81,
        lng: 15.97,
        url: "https://www.ina.hr/station/unpriced/",
      },
    ];
    const fetcher = orderedResponses(
      `<station-locator stations="${JSON.stringify(locations).replaceAll('"', "&quot;")}"></station-locator>`,
      `<section class="station"><table>
        <tr><th>Radno vrijeme</th><th>Radni dan</th><th>Subota</th><th>Nedjelja</th><th>Blagdani</th></tr>
        <tr><td>Sezonsko</td><td>08-16</td><td>08-15</td><td>08-15</td><td>1.1.2027. NE RADI, 6.1.2027. 08-15</td></tr>
        </table></section>`,
    );
    const records = await inaHoursSource.fetchHours(signal, new Set(["S145"]), [
      {
        chain: "ina",
        code: "S145",
        address: "Obala sv. Benedikta 1",
        city: "Cres",
        zipcode: "51557",
      },
    ]);

    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
      "https://www.ina.hr/trazilica-benzinskih-postaja/",
      pageUrl,
    ]);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      code: "S145",
      hours: {
        sundays: "weekly",
        weekly: Array(7).fill(null),
        dated: [
          { date: "2027-01-01", ranges: [] },
          { date: "2027-01-06", ranges: [{ opens: "08:00", closes: "15:00" }] },
        ],
      },
    });
  });

  it("leaves unconfirmed Petrol Sunday and holiday hours unknown", async () => {
    const url =
      "https://www.petrol.hr/prodajna-mjesta/3612-pm-puscine-benzinska-postaja";
    orderedResponses(
      `<urlset><url><loc>${url}</loc></url></urlset>`,
      `<h2>Radno vrijeme</h2>
      <p class="location-detail__working-time-day">radnim danom</p>
      <p class="location-detail__working-time-hour">06:00-22:00</p>
      <p class="location-detail__working-time-day">nedjelja i praznici</p>
      <p class="location-detail__working-time-hour">07:00-21:00</p>`,
    );
    const [branch] = await petrolHoursSource.fetchHours(
      signal,
      new Set(["3612"]),
    );
    expect(branch?.hours.sundays).toBe("weekly");
    expect(branch?.hours.weekly[6]).toBeNull();
    expect(branch?.hours.dated).toEqual([]);
  });

  it("leaves unconfirmed Tifon Sunday and holiday hours unknown", async () => {
    orderedResponses(
      JSON.stringify([
        {
          brand: "Tifon",
          stationStatus: "1",
          code: "0000000001",
          address: "Ilica 5",
          city: "Zagreb",
          openedHours: {
            openedSummerWeekDay: "06:00-22:00",
            openedWinterWeekDay: "06:00-22:00",
            openedSummerSaturday: "07:00-21:00",
            openedWinterSaturday: "07:00-21:00",
          },
        },
      ]),
    );
    const [branch] = await tifonHoursSource.fetchHours(
      signal,
      new Set(["001T"]),
    );
    expect(branch?.hours.sundays).toBe("weekly");
    expect(branch?.hours.weekly[6]).toBeNull();
    expect(branch?.hours.dated).toEqual([]);
  });
});
