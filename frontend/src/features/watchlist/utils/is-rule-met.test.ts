import { describe, expect, it } from "vitest";

import { WatchType } from "@/lib/api/types";
import { isRuleMet } from "@/features/watchlist/utils/is-rule-met";

const rule = (watchType: WatchType, thresholdValue: number) => ({
  watchType,
  thresholdValue,
});

describe("isRuleMet", () => {
  it("accepts exactly the threshold, in percent and in euros", () => {
    expect(isRuleMet(rule(WatchType.percentage, 10), 290, 261)).toBe(true);
    expect(isRuleMet(rule(WatchType.percentage, 10), 290, 262)).toBe(false);
    expect(isRuleMet(rule(WatchType.absolute, 0.29), 290, 261)).toBe(true);
    expect(isRuleMet(rule(WatchType.absolute, 0.3), 290, 261)).toBe(false);
  });

  it("is never met at the usual price or above it", () => {
    expect(isRuleMet(rule(WatchType.percentage, 0), 290, 290)).toBe(false);
    expect(isRuleMet(rule(WatchType.absolute, 0.1), 290, 320)).toBe(false);
  });
});
