import { afterEach, expect, it, vi } from "vitest";

import { QUEUED_WRITE_MAX_AGE_MS } from "@/lib/offline/writes/queued-write-expiry";
import {
  forgetWatchAliases,
  keptWatchId,
  rememberWatch,
} from "./watch-aliases";

afterEach(() => {
  forgetWatchAliases("a");
  forgetWatchAliases("b");
  vi.restoreAllMocks();
});

it("resolves a stale removal in a freshly loaded tab for that account only", async () => {
  rememberWatch("a", "made", "kept");
  vi.resetModules();
  const other = await import("./watch-aliases");
  expect(other.keptWatchId("a", "made")).toBe("kept");
  expect(other.keptWatchId("b", "made")).toBe("made");
  other.rememberWatch("a", "kept", "final");
  expect(keptWatchId("a", "made")).toBe("final");
  forgetWatchAliases("a");
  expect(other.keptWatchId("a", "made")).toBe("made");
});

it("forgets previous accounts on switch and expires the current account's aliases", () => {
  rememberWatch("a", "made", "first");
  rememberWatch("b", "made", "second");
  forgetWatchAliases("b", true);
  expect(keptWatchId("a", "made")).toBe("made");
  expect(keptWatchId("b", "made")).toBe("second");
  vi.spyOn(Date, "now").mockReturnValue(
    Date.now() + QUEUED_WRITE_MAX_AGE_MS + 1,
  );
  expect(keptWatchId("b", "made")).toBe("made");
});
