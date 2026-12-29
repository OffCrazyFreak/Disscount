import { afterEach, expect, it, vi } from "vitest";

import { boskovicHoursSource } from "./boskovic-hours-source.js";

function card(code: number, weekdays: string, sunday = "NE RADIMO") {
  return `<h2 class="elementor-heading-title">PJ${code}</h2>
  <div class="elementor-widget-container">Biškupci 11a, Velika 34330</div>
  <div class="elementor-widget-container"><p>Radno vrijeme</p></div>
  <div class="elementor-widget-container"><p>Ponedjeljak &#8211; petak:</p></div>
  <div class="elementor-widget-container">${weekdays}</div>
  <div class="elementor-widget-container"><p>Subota:</p></div>
  <div class="elementor-widget-container">06:30 &#8211; 20:00</div>
  <div class="elementor-widget-container"><p>Nedjelja:</p></div>
  <div class="elementor-widget-container">${sunday}</div>
  <div class="elementor-widget-container"><p>Blagdan/praznik: <strong>NE RADIMO</strong></p></div>`;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const signal = new AbortController().signal;
const open = (opens: string, closes: string) => [{ opens, closes }];

it("matches a priced Bošković branch and dates only its published Sundays", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-27T15:00:00Z"));
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(
          card(
            151,
            "06:30 &#8211; 20:00",
            "07:00 &#8211; 13:00, 20.12., 27.12.2020., 03.01., 10.01.2027.",
          ) + card(152, "07:00-20:00"),
        ),
      ),
  );

  const records = await boskovicHoursSource.fetchHours(
    signal,
    new Set(["151"]),
  );

  expect(boskovicHoursSource.datedInOverlay).toBe(true);
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    code: "151",
    address: "Biškupci 11a, Velika 34330",
    hours: {
      weekly: [...Array(6).fill(open("06:30", "20:00")), null],
      dated: [
        { date: "2027-01-03", ranges: open("07:00", "13:00") },
        { date: "2027-01-10", ranges: open("07:00", "13:00") },
      ],
    },
  });
});

it("keeps split shifts and leaves a weekday the shop did not publish unknown", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(
          card(
            90,
            "pon,ut,čet i pet od 6:30-11:30 te od 17:00-19:00 , sri od 6:30 do 12:30",
          ) +
            card(
              126,
              "Pon, Uto, Sri, Čet: 07:00 &#8211; 12.00 &amp; 17:00 &#8211; 19:00; Sub: 07:00 &#8211; 13:00",
            ) +
            card(70, "07:=0 &#8211; 22:00"),
        ),
      ),
  );

  const records = await boskovicHoursSource.fetchHours(
    signal,
    new Set(["90", "126", "70"]),
  );
  const split = [...open("06:30", "11:30"), ...open("17:00", "19:00")];
  expect(records[0]?.hours.weekly).toEqual([
    split,
    split,
    open("06:30", "12:30"),
    split,
    split,
    open("06:30", "20:00"),
    null,
  ]);
  expect(records[1]?.hours.weekly[4]).toBeNull();
  expect(records[2]?.hours.weekly[0]).toBeNull();
  expect(records.every((row) => row.hours.dated.length === 0)).toBe(true);
});

it("does not choose between duplicate Bošković cards", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response(card(151, "06:30-20:00") + card(151, "07:00-21:00")),
      ),
  );
  expect(
    await boskovicHoursSource.fetchHours(signal, new Set(["151"])),
  ).toEqual([]);
});
