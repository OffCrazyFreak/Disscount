import { describe, expect, it } from "vitest";

import { parseLidlStore } from "./lidl-hours-source.js";

const day = (opens: string, closes: string) => [{ opens, closes }];
const TODAY = "2026-11-04";

describe("parseLidlStore", () => {
  it("reads Lidl's GroceryStore JSON-LD", () => {
    const jsonLd = {
      "@type": "GroceryStore",
      address: {
        streetAddress: "Ulica kralja Tomislava 48",
        addressLocality: "Beli Manastir",
        postalCode: "31300",
      },
      geo: { latitude: 45.7719, longitude: 18.60585 },
      openingHoursSpecification: [
        {
          dayOfWeek: [
            "Monday",
            "Tuesday",
            "Wednesday",
            "Thursday",
            "Friday",
            "Saturday",
          ],
          opens: "08:00",
          closes: "21:00",
        },
      ],
      specialOpeningHoursSpecification: [
        {
          validFrom: "2026-11-15",
          validThrough: "2026-11-15",
          opens: "08:00",
          closes: "18:00",
        },
      ],
    };
    const record = parseLidlStore(
      `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`,
      "https://www.lidl.hr/s/hr-HR/trazilica-trgovina/beli-manastir/ulica-kralja-tomislava-48/",
      TODAY,
    );

    expect(record?.hours.weekly[5]).toEqual(day("08:00", "21:00"));
    expect(record?.hours.weekly[6]).toEqual([]);
    expect(record?.hours.dated).toEqual([
      { date: "2026-11-15", ranges: day("08:00", "18:00") },
      { date: "2026-11-08", ranges: [] },
    ]);
  });
});
