import { expect, it } from "vitest";

import { dueSearches } from "./due-searches.js";
import { EVERYDAY_SEARCHES, LIKELY_SEARCHES } from "./likely-searches.js";

const ALL = LIKELY_SEARCHES.length;
const MORNING = new Date("2026-12-28T09:00:00Z");
const AFTERNOON = new Date("2026-12-28T15:00:00Z");

const YESTERDAY = { version: "old", ready: ALL, wholeListOn: "2026-12-27" };
const TODAY = { version: "new", ready: ALL, wholeListOn: "2026-12-28" };

it("starts with the everyday words after a new rebuild", () => {
  expect(dueSearches(YESTERDAY, "new", MORNING)).toEqual({
    ready: 0,
    until: EVERYDAY_SEARCHES,
    wholeListOn: "2026-12-27",
  });
});

it("goes on to the whole list once prices settle in the afternoon", () => {
  const last = { ...YESTERDAY, version: "new", ready: EVERYDAY_SEARCHES };

  expect(dueSearches(last, "new", AFTERNOON)).toEqual({
    ready: EVERYDAY_SEARCHES,
    until: ALL,
    wholeListOn: "2026-12-28",
  });
});

it("still owes the whole list when a rebuild or a failure cut it short", () => {
  const last = { ...YESTERDAY, version: "new", ready: 5 };

  expect(dueSearches(last, "new", AFTERNOON).until).toBe(ALL);
  expect(dueSearches(last, "newest", AFTERNOON).until).toBe(ALL);
});

it("prepares only the everyday words for a rebuild after the whole list", () => {
  expect(dueSearches(TODAY, "newest", AFTERNOON).until).toBe(EVERYDAY_SEARCHES);
});
