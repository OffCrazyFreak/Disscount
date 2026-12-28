import { expect, it } from "vitest";

import { dueSearches, pendingSearches } from "./due-searches.js";
import { EVERYDAY_SEARCHES, LIKELY_SEARCHES } from "./likely-searches.js";

const ALL = LIKELY_SEARCHES.length;
const MORNING = new Date("2026-12-28T09:00:00Z");
const AFTERNOON = new Date("2026-12-28T15:00:00Z");

const YESTERDAY = { version: "old", ready: ALL, wholeListOn: "2026-12-27" };
const TODAY = { version: "new", ready: ALL, wholeListOn: "2026-12-28" };

it("starts with the everyday words after a new rebuild", () => {
  expect(dueSearches(YESTERDAY, "new", MORNING)).toEqual({
    preparedOn: "2026-12-28",
    failed: [],
    ready: 0,
    until: EVERYDAY_SEARCHES,
    wholeListOn: "2026-12-27",
  });
});

it("goes on to the whole list once prices settle in the afternoon", () => {
  const last = {
    ...YESTERDAY,
    version: "new",
    preparedOn: "2026-12-28",
    ready: EVERYDAY_SEARCHES,
  };

  expect(dueSearches(last, "new", AFTERNOON)).toEqual({
    preparedOn: "2026-12-28",
    failed: [],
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

it("renews yesterday's answers after 16:00 even without a rebuild", () => {
  expect(dueSearches(YESTERDAY, "old", MORNING).ready).toBe(ALL);
  expect(dueSearches(YESTERDAY, "old", AFTERNOON).ready).toBe(0);
  expect(dueSearches(TODAY, "new", AFTERNOON).ready).toBe(ALL);
});

it("keeps a morning retry from counting as the afternoon refresh", () => {
  const last = { ...YESTERDAY, preparedOn: "2026-12-27", failed: [1] };
  const morning = dueSearches(last, "old", MORNING);
  expect(morning.preparedOn).toBe("2026-12-27");
  expect(morning.failed).toEqual([1]);
  expect(dueSearches(last, "old", AFTERNOON).failed).toEqual([]);
});

it("resumes a partial afternoon pass on the same day", () => {
  const last = {
    ...YESTERDAY,
    preparedOn: "2026-12-28",
    ready: 500,
    failed: [2],
  };
  expect(dueSearches(last, "old", AFTERNOON)).toMatchObject({
    ready: 500,
    failed: [2],
    until: ALL,
  });
});

it("gives untouched words a turn even with five failed retries", () => {
  const due = dueSearches(
    { ...TODAY, ready: 10, failed: [0, 2, 4, 6, 8] },
    "new",
    MORNING,
  );
  expect([...pendingSearches(due)].slice(0, 6)).toEqual([0, 10, 2, 11, 4, 12]);
});
