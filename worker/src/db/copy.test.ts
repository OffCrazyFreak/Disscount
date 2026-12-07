import { describe, expect, it } from "vitest";

import { toCsv } from "./copy.js";

describe("toCsv", () => {
  it("writes no record for no rows, which COPY would read as a blank one", () => {
    expect(toCsv([])).toBe("");
  });

  it("quotes empty text and leaves null empty", () => {
    expect(toCsv([["a,b", "", null, 1]])).toBe('"a,b","",,1\n');
  });
});
