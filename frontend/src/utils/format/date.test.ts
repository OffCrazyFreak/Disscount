import { afterEach, describe, expect, it, vi } from "vitest";

import {
  buildDateWindow,
  formatRelativeTime,
  relativeDayOf,
  parseServerDate,
} from "@/utils/format/date";

afterEach(() => {
  vi.useRealTimers();
});

describe("parseServerDate", () => {
  it("reads a zone-less backend timestamp as UTC", () => {
    expect(parseServerDate("2026-10-12T22:30:00").toISOString()).toBe(
      "2026-10-12T22:30:00.000Z",
    );
    expect(parseServerDate("2026-10-12 22:30").toISOString()).toBe(
      "2026-10-12T22:30:00.000Z",
    );
  });

  it("keeps an explicit offset as written", () => {
    expect(parseServerDate("2026-10-12T22:30:00+02:00").toISOString()).toBe(
      "2026-10-12T20:30:00.000Z",
    );
  });

  it("passes epoch millis and Dates through", () => {
    expect(parseServerDate(0).getTime()).toBe(0);
    expect(parseServerDate(new Date(5)).getTime()).toBe(5);
  });
});

describe("buildDateWindow", () => {
  it("ends today and never reaches before the earliest day", () => {
    vi.useFakeTimers({ now: new Date(2026, 9, 13, 12) });

    expect(buildDateWindow(3, "2026-10-01")).toEqual([
      "2026-10-11",
      "2026-10-12",
      "2026-10-13",
    ]);
    expect(buildDateWindow(30, "2026-10-12")).toEqual([
      "2026-10-12",
      "2026-10-13",
    ]);
    expect(buildDateWindow(-1, "2026-10-10")).toHaveLength(4);
  });

  it("is empty when the earliest day is in the future", () => {
    vi.useFakeTimers({ now: new Date(2026, 9, 13, 12) });

    expect(buildDateWindow(7, "2026-10-20")).toEqual([]);
  });
});

describe("buildDateWindow on a device outside Croatia", () => {
  // 00:30 on 14 October in Zagreb, still the afternoon of 13 October in Los Angeles.
  const justAfterZagrebMidnight = new Date("2026-10-13T22:30:00Z");

  it("ends on Zagreb's today, not the device's", () => {
    vi.stubEnv("TZ", "America/Los_Angeles");
    vi.useFakeTimers({ now: justAfterZagrebMidnight });

    expect(new Date().getDate()).toBe(13);
    expect(buildDateWindow(3, "2026-10-01")).toEqual([
      "2026-10-12",
      "2026-10-13",
      "2026-10-14",
    ]);
  });

  it("counts available days from Zagreb's today too", () => {
    vi.stubEnv("TZ", "Pacific/Kiritimati");
    vi.useFakeTimers({ now: new Date("2026-10-13T12:00:00Z") });

    expect(buildDateWindow(30, "2026-10-13")).toEqual(["2026-10-13"]);
    expect(buildDateWindow(-1, "2026-10-12")).toEqual([
      "2026-10-12",
      "2026-10-13",
    ]);
  });

  it("steps over the autumn clock change without skipping a day", () => {
    vi.useFakeTimers({ now: new Date("2026-10-26T12:00:00Z") });

    expect(buildDateWindow(3, "2026-10-01")).toEqual([
      "2026-10-24",
      "2026-10-25",
      "2026-10-26",
    ]);
  });
});

describe("formatRelativeTime", () => {
  it("picks the largest whole unit in the reader's language", () => {
    vi.useFakeTimers({ now: new Date("2026-10-13T12:00:00Z") });

    expect(formatRelativeTime(new Date("2026-10-12T12:00:00Z"), "hr")).toBe(
      "jučer",
    );
    expect(formatRelativeTime(Date.now() - 3 * 3_600_000, "en")).toBe(
      "3 hours ago",
    );
  });
});

describe("relativeDayOf", () => {
  const now = new Date("2026-12-06T12:00:00Z");

  it("counts days on the Croatian calendar", () => {
    // 23:30 UTC on the 5th is already the 6th in Zagreb.
    expect(relativeDayOf(Date.parse("2026-12-05T23:30:00Z"), now)).toBe(
      "today",
    );
    expect(relativeDayOf(Date.parse("2026-12-05T10:00:00Z"), now)).toBe(
      "yesterday",
    );
    expect(relativeDayOf(Date.parse("2026-12-03T10:00:00Z"), now)).toBe(
      "other",
    );
  });
});
