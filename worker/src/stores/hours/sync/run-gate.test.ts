import { describe, expect, it } from "vitest";

import { gateRun } from "./run-gate.js";

function gate(acceptedCount: number | null, rejectedInARow = 0) {
  return { acceptedCount, rejectedInARow };
}

describe("gateRun", () => {
  it("accepts a first run and small changes", () => {
    expect(gateRun(120, gate(null))).toBe("accepted");
    expect(gateRun(110, gate(120))).toBe("accepted");
    expect(gateRun(150, gate(120))).toBe("accepted");
  });

  it("rejects an empty run and a sharp drop", () => {
    expect(gateRun(0, gate(null))).toBe("rejected");
    expect(gateRun(80, gate(120))).toBe("rejected");
    expect(gateRun(80, gate(120, 1))).toBe("rejected");
  });

  it("accepts a sharp drop on its third run in a row, but never an empty one", () => {
    expect(gateRun(80, gate(120, 2))).toBe("accepted");
    expect(gateRun(0, gate(120, 5))).toBe("rejected");
  });
});
