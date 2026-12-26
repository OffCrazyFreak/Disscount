import { describe, expect, it } from "vitest";

import { parseEurospinPage } from "./eurospin-hours.js";

// Trimmed from https://www.eurospin.com/hr-hr/nase-poslovnice/duga-resa/ on 2026-12-13.
const PAGE = `<script type="application/ld+json">{"@type":"WebPage","name":"Home"}</script>
<script type="application/ld+json">{
  "@context": "https://schema.org",
  "@type": "GroceryStore",
  "address": { "@type": "PostalAddress", "streetAddress": "Ulica bana Josipa Jelačića 29", "addressLocality": "Duga Resa", "postalCode": "47250" },
  "geo": { "@type": "GeoCoordinates", "latitude": 45.453065134998525, "longitude": 15.494924342148146 },
  "openingHoursSpecification": [{
    "@type": "OpeningHoursSpecification",
    "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    "opens": "07:00",
    "closes": "21:00"
  }]
}</script>`;

const open = [{ opens: "07:00", closes: "21:00" }];

describe("parseEurospinPage", () => {
  it("reads the week but leaves Sunday to dated entries when the list says closed", () => {
    expect(parseEurospinPage(PAGE, false)).toEqual({
      weekly: [open, open, open, open, open, open, null],
      dated: [],
      sundays: "dated",
    });
  });

  it("keeps Sunday for a store the list says opens every Sunday", () => {
    const hours = parseEurospinPage(PAGE, true);

    expect(hours?.weekly[6]).toEqual(open);
    expect(hours?.sundays).toBe("weekly");
  });

  it("leaves Sunday unknown when the page names none, even if the list says open", () => {
    const hours = parseEurospinPage(PAGE.replace(', "Sunday"', ""), true);

    expect(hours?.weekly[6]).toBeNull();
    expect(hours?.sundays).toBe("dated");
  });

  it("finds nothing on a page without the store's JSON-LD", () => {
    expect(parseEurospinPage("<html></html>", false)).toBeUndefined();
  });
});
