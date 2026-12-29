import { describe, expect, it, vi } from "vitest";

import type { HoursOverlayDto, StoreHoursRowDto } from "@/lib/api/schemas";

vi.mock("server-only", () => ({}));

const { buildStoreHours, hoursWindow } =
  await import("@/lib/store-hours/build-store-hours");
const { HOURS_CHAINS } = await import("@/lib/store-hours/hours-chains");

type Row = StoreHoursRowDto;
type Overlay = HoursOverlayDto;

const verifiedAt = "2026-11-02T06:00:00.000Z";
const announcedAt = "2026-11-05T06:00:00.000Z";
const open = [{ opens: "07:00", closes: "21:00" }];
const window = hoursWindow(new Date("2026-11-04T10:00:00Z"));

function row(overrides: Partial<Row> = {}): Row {
  return {
    chain: "konzum",
    code: "101",
    weekly: [open, open, open, open, open, open, []],
    exceptions: [],
    sundays: "dated",
    source: "chain",
    checkUrl: "https://example.hr/store/101",
    verifiedAt,
    ...overrides,
  };
}

function overlay(overrides: Partial<Overlay>): Overlay {
  return {
    chain: "konzum",
    code: "101",
    date: "2026-11-08",
    ranges: open,
    source: "chain",
    verifiedAt: announcedAt,
    ...overrides,
  };
}

describe("buildStoreHours", () => {
  it("keeps the latest word per date, the more specific one on a tie", () => {
    const stores = buildStoreHours(
      [
        row({
          exceptions: [
            { date: "2026-11-08", ranges: [] },
            { date: "2026-11-29", ranges: [] },
          ],
        }),
      ],
      [
        overlay({}),
        overlay({ code: "", date: "2026-11-15", ranges: [] }),
        overlay({ date: "2026-11-15" }),
        overlay({ code: "", date: "2026-11-22", ranges: [] }),
        overlay({ date: "2026-11-29", verifiedAt }),
      ],
      window,
    );

    expect(stores["konzum:101"].dated).toStrictEqual([
      {
        date: "2026-11-08",
        ranges: open,
        verifiedAt: announcedAt,
      },
      {
        date: "2026-11-15",
        ranges: open,
        verifiedAt: announcedAt,
      },
      { date: "2026-11-22", ranges: [], verifiedAt: announcedAt },
      { date: "2026-11-29", ranges: [], verifiedAt: verifiedAt },
    ]);
  });

  it("drops a malformed row instead of the whole response", () => {
    const stores = buildStoreHours(
      [
        row({ code: "102", checkUrl: "javascript:alert(1)" }),
        row({ code: "103", weekly: [open] }),
        row(),
      ],
      [],
      window,
    );

    expect(Object.keys(stores)).toStrictEqual(["konzum:101"]);
  });

  it("drops dated entries outside the window", () => {
    const stores = buildStoreHours(
      [row({ exceptions: [{ date: "2026-10-01", ranges: [] }] })],
      [overlay({ date: "2027-03-01" })],
      window,
    );

    expect(stores["konzum:101"].dated).toStrictEqual([]);
  });

  it("falls back to the chain's finder when the backend sends no store page", () => {
    const stores = buildStoreHours(
      [row(), row({ code: "102", checkUrl: null })],
      [],
      window,
    );

    expect(stores["konzum:101"].checkUrl).toBe("https://example.hr/store/101");
    expect(stores["konzum:102"].checkUrl).toBe(HOURS_CHAINS.konzum.finderUrl);
  });

  it("hides a switched off chain and its announcements, not OpenStreetMap", () => {
    const original = HOURS_CHAINS.konzum;
    HOURS_CHAINS.konzum = { ...original, enabled: false };

    try {
      const stores = buildStoreHours(
        [row(), row({ code: "102", source: "osm" })],
        [overlay({ code: "102" }), overlay({ code: "" })],
        window,
      );

      expect(Object.keys(stores)).toStrictEqual(["konzum:102"]);
      expect(stores["konzum:102"].dated).toStrictEqual([]);
    } finally {
      HOURS_CHAINS.konzum = original;
    }
  });
});
