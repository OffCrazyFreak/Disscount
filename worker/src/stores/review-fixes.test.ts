import { describe, expect, it } from "vitest";

import { addressesMatch, parseAddress } from "./address-key.js";
import { houseNumber } from "./dgu/gml-fields.js";
import { createMemberScanner } from "./dgu/gml-scanner.js";
import { parseSparHours } from "./hours/chains/spar-hours.js";
import { parseStudenacPage } from "./hours/chains/studenac-hours.js";
import { parseDayText, weekFromLabelled } from "./hours/parse/hours-text.js";
import { labelledLines } from "./hours/parse/labelled-lines.js";
import { readPlacedAddress } from "./sync/matching/address-place.js";
import { decodeEntities, normalizeForSearch } from "./text.js";

// Cases CodeRabbit found in the store code copied from the web app (#876).
describe("store code edge cases", () => {
  it("tells numbered streets apart by their one-digit number", () => {
    expect(
      addressesMatch(
        parseAddress("1. odvojak 10"),
        parseAddress("2. odvojak 10"),
      ),
    ).toBe(false);
    expect(
      addressesMatch(
        parseAddress("1. odvojak 10"),
        parseAddress("1. odvojak 10"),
      ),
    ).toBe(true);
  });

  it("keeps the month of a street named for a date", () => {
    expect(readPlacedAddress("Ulica 1 svibnja").places).toEqual([]);
    expect(readPlacedAddress("Kralja Tomislava 9 Ladimirevci").places).toEqual([
      "ladimirevci",
    ]);
  });

  it("refuses a register file that ends inside a member", () => {
    const scanner = createMemberScanner(() => {});

    scanner.write(
      new TextEncoder().encode("<wfs:member>a</wfs:member><wfs:member>cut"),
    );

    expect(() => scanner.end()).toThrow("GML ends inside a member");
  });

  it("reads a house number written over several lines", () => {
    const member = `<ad:LocatorDesignator>
      <ad:designator>56</ad:designator>
      <ad:type xlink:href="http://inspire.ec.europa.eu/codelist/LocatorDesignatorTypeValue/addressNumber"/>
    </ad:LocatorDesignator>`;

    expect(houseNumber(member)).toBe("56");
  });

  it("keeps Spar's dated hours when it lists no week", () => {
    const hours = parseSparHours(
      {
        shopHours: [],
        specialShopHours: [
          {
            openingHours: {
              dayType: {
                year: 2026,
                month: 11,
                dayOfMonth: 15,
                hourOfDay: 0,
                minute: 0,
              },
              from1: {
                year: 2026,
                month: 11,
                dayOfMonth: 15,
                hourOfDay: 8,
                minute: 0,
              },
              to1: {
                year: 2026,
                month: 11,
                dayOfMonth: 15,
                hourOfDay: 14,
                minute: 0,
              },
            },
          },
        ],
      } as unknown as Parameters<typeof parseSparHours>[0],
      "2026-11-04",
    );

    expect(hours?.dated).toHaveLength(1);
  });

  it("dates a Studenac week that runs over New Year from December", () => {
    const page = `<div class="marketsingle__workhours"><h2>Radno vrijeme <small>28.12 - 03.01.2027.</small></h2>
<ul><li> Ponedjeljak: <strong>07:00-21:00</strong></li></ul></div>`;

    expect(parseStudenacPage(page, "2026-12-28")?.weekly[0]).toEqual([
      { opens: "07:00", closes: "21:00" },
    ]);
  });

  it("reads Closed and equal ends as a closed day", () => {
    expect(weekFromLabelled(labelledLines("Sunday: Closed"))[6]).toEqual([]);
    expect(parseDayText("00:00 - 00:00")).toEqual([]);
  });

  it("forgets earlier hours when a later line for the day is unreadable", () => {
    const weekly = weekFromLabelled(
      labelledLines("Pon-Sub: 07:00 - 20:00 | Sub: 25:00 - 26:00"),
    );

    expect(weekly[0]).toEqual([{ opens: "07:00", closes: "20:00" }]);
    expect(weekly[5]).toBeNull();
  });

  it("keeps a day's hours when a later line for it is a dated note", () => {
    const weekly = weekFromLabelled([
      ["Pon - Sub", "07:00 - 21:00"],
      ["Subota", "24.12. 07:00 - 12:00"],
    ]);

    expect(weekly[5]).toEqual([{ opens: "07:00", closes: "21:00" }]);
  });

  it("folds a capital ẞ like ß and leaves unknown entities alone", () => {
    expect(normalizeForSearch("STRAẞE")).toBe(normalizeForSearch("Straße"));
    expect(decodeEntities("a &constructor; b &amp; c")).toBe(
      "a &constructor; b & c",
    );
  });
});
