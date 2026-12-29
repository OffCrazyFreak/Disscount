import { describe, expect, it } from "vitest";

import { normalizeCroatianPhone } from "./phone.js";

describe("normalizeCroatianPhone", () => {
  it("writes the chains' spellings as one form", () => {
    expect(normalizeCroatianPhone("+385/51/505-170")).toBe("+38551505170");
    expect(normalizeCroatianPhone("044 494 168")).toBe("+38544494168");
    expect(normalizeCroatianPhone("+385 91 2481 995")).toBe("+385912481995");
  });

  it("refuses an empty, foreign or broken number", () => {
    expect(normalizeCroatianPhone("")).toBeNull();
    expect(normalizeCroatianPhone("+386 1 234 5678")).toBeNull();
    expect(normalizeCroatianPhone("051 50")).toBeNull();
  });
});
