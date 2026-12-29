import { describe, expect, it } from "vitest";

import { hasLoadFailed } from "@/lib/load-state/has-load-failed";

const LOADED = {
  data: [] as unknown,
  isEnabled: true,
  isError: false,
  isPaused: false,
  isPlaceholderData: false,
};
const MISSING = { ...LOADED, data: undefined };

describe("hasLoadFailed", () => {
  it.each([
    ["an empty answer", LOADED, false],
    ["a first load still running", MISSING, false],
    ["a failed first load", { ...MISSING, isError: true }, true],
    ["a first load waiting offline", { ...MISSING, isPaused: true }, true],
    [
      "a load nobody asked for",
      { ...MISSING, isPaused: true, isEnabled: false },
      false,
    ],
    ["a failed refresh over saved data", { ...LOADED, isError: true }, false],
    [
      "an offline refresh over saved data",
      { ...LOADED, isPaused: true },
      false,
    ],
    [
      "the previous search kept while offline",
      { ...LOADED, isPaused: true, isPlaceholderData: true },
      true,
    ],
    [
      "the previous search kept while the new one loads",
      { ...LOADED, isPlaceholderData: true },
      false,
    ],
  ])("%s", (_name, query, expected) => {
    expect(hasLoadFailed(query)).toBe(expected);
  });
});
