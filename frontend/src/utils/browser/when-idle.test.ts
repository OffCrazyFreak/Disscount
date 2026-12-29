// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { untilIdleOrHidden } from "@/utils/browser/when-idle";

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
}

describe("untilIdleOrHidden", () => {
  beforeEach(() => vi.useFakeTimers());

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("waits until the page has nothing better to do", async () => {
    const onDone = vi.fn();
    void untilIdleOrHidden().then(onDone);

    await vi.advanceTimersByTimeAsync(0);
    expect(onDone).not.toHaveBeenCalled();

    await vi.runAllTimersAsync();
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("stops waiting once the app is left", async () => {
    const onDone = vi.fn();
    void untilIdleOrHidden().then(onDone);

    setVisibility("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);

    expect(onDone).toHaveBeenCalledOnce();
  });

  it("does not wait in an app that is already hidden", async () => {
    setVisibility("hidden");

    await expect(untilIdleOrHidden()).resolves.toBeUndefined();
  });
});
