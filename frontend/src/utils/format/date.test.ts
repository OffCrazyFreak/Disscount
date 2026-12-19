import { afterEach, describe, expect, it, vi } from "vitest";

import { formatRelativeTime, parseServerDate } from "@/utils/format/date";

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
