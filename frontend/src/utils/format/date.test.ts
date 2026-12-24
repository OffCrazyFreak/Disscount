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
  const now = new Date("2026-10-13T12:00:00Z");

  it("picks the largest whole unit in the reader's language", () => {
    expect(
      formatRelativeTime(new Date("2026-10-12T12:00:00Z"), now, "hr"),
    ).toBe("jučer");
    expect(formatRelativeTime(now.getTime() - 3 * 3_600_000, now, "en")).toBe(
      "3 hours ago",
    );
  });

  it("never calls a moment after the last tick the future", () => {
    expect(formatRelativeTime(now.getTime() + 40_000, now, "en")).toBe("now");
  });
});
