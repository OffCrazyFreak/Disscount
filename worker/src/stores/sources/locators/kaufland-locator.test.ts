import { describe, expect, it } from "vitest";

import { parseKauflandPage } from "./kaufland-locator.js";

const URL =
  "https://www.kaufland.hr/usluge/poslovnica/zupa-dubrovacka-7430.html";

// Trimmed from the store page as served on 2026-12-13.
function page(day = "Monday", lat = "42.6312817") {
  return `<div class="o-store-details" data-force-store-change="HR7430">
  <div class="m-store-info" data-lat="${lat}" data-lng="18.1629281" itemscope itemtype="http://schema.org/Store">
    <span itemprop="streetAddress" content="Ulica Sima Savinovića 2">Ulica Sima Savinovića 2</span>
    <span itemprop="postalCode" content="20207"></span>
    <span itemprop="addressLocality" content="Čibača"></span>
    <span itemscope itemtype="http://schema.org/OpeningHoursSpecification" itemprop="openingHoursSpecification">
      <link itemprop="dayOfWeek" href="http://schema.org/${day}"/>
      <time itemprop="opens" content="07:00:00"></time>
      <time itemprop="closes" content="21:00:00"></time>
    </span>
  </div>
</div>`;
}

describe("parseKauflandPage", () => {
  it("reads the store code, point, address and week from a store page", () => {
    const store = parseKauflandPage(page(), URL);

    expect(store).toMatchObject({
      code: "7430",
      address: "Ulica Sima Savinovića 2",
      city: "Čibača",
      zipcode: "20207",
      lat: 42.6312817,
      lon: 18.1629281,
      pageUrl: URL,
    });
    expect(store?.hours?.weekly[0]).toEqual([
      { opens: "07:00", closes: "21:00" },
    ]);
  });

  it("skips a page without a point inside Croatia", () => {
    expect(parseKauflandPage(page("Monday", "48.2"), URL)).toBeNull();
  });
});
