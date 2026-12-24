import { expect, it } from "vitest";

import { isOfflineDue } from "./due.js";

const YESTERDAY = {
  version: "2026-12-23|2026-12-23T10:05:00.000Z",
  writtenAt: "2026-12-23T10:40:00.000Z",
  ids: "a",
};
const EARLY = "2026-12-24|2026-12-24T08:05:00.000Z";
const FULL = "2026-12-24|2026-12-24T10:05:00.000Z";

function dueAt(time: string, newest: string, last = YESTERDAY, ids = "a") {
  return isOfflineDue(new Date(`2026-12-24T${time}:00Z`), newest, last, ids);
}

it("waits for the first archive from 11 o'clock in Zagreb", () => {
  expect(dueAt("08:40", EARLY)).toBe(false);
  expect(dueAt("10:40", FULL)).toBe(true);
});

it("takes the newest archive at 16 o'clock when no later one came", () => {
  expect(dueAt("14:59", EARLY)).toBe(false);
  expect(dueAt("15:00", EARLY)).toBe(true);
});

it("writes once a day and never the same version twice", () => {
  const today = { ...YESTERDAY, writtenAt: "2026-12-24T10:40:00.000Z" };

  expect(dueAt("19:30", "2026-12-24|2026-12-24T19:05:00.000Z", today)).toBe(
    false,
  );
  expect(dueAt("16:00", YESTERDAY.version)).toBe(false);
});

it("writes at once when there are none yet or the products were numbered anew", () => {
  expect(isOfflineDue(new Date("2026-12-24T08:40:00Z"), EARLY, null, "a")).toBe(
    true,
  );
  expect(dueAt("08:40", YESTERDAY.version, YESTERDAY, "b")).toBe(true);
});
