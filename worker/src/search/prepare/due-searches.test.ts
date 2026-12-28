import { expect, it } from "vitest";

import { dueSearches } from "./due-searches.js";
import { EVERYDAY_SEARCHES, LIKELY_SEARCHES } from "./likely-searches.js";

const ALL = LIKELY_SEARCHES.length;
const MORNING = new Date("2026-12-28T09:00:00Z");
const AFTERNOON = new Date("2026-12-28T15:00:00Z");

it("starts with the everyday words after a new rebuild", () => {
  const last = { rebuiltAt: "old", ready: ALL, wholeListOn: "2026-12-27" };

  expect(dueSearches(last, "new", MORNING)).toEqual({
    prepared: { rebuiltAt: "new", ready: 0, wholeListOn: "2026-12-27" },
    until: EVERYDAY_SEARCHES,
  });
});

it("goes on to the whole list once prices settle in the afternoon", () => {
  const last = { rebuiltAt: "new", ready: 200, wholeListOn: "2026-12-27" };

  expect(dueSearches(last, "new", AFTERNOON)).toEqual({
    prepared: { ...last, wholeListOn: "2026-12-28" },
    until: ALL,
  });
});

it("prepares only the everyday words for a second rebuild that evening", () => {
  const last = { rebuiltAt: "new", ready: ALL, wholeListOn: "2026-12-28" };

  expect(dueSearches(last, "newest", AFTERNOON).until).toBe(EVERYDAY_SEARCHES);
});

it("finishes a list cut short the evening before, and still counts a new day as due", () => {
  const last = { rebuiltAt: "new", ready: 700, wholeListOn: "2026-12-27" };

  expect(dueSearches(last, "new", MORNING)).toEqual({
    prepared: last,
    until: ALL,
  });
});
