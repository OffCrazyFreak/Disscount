import { onlineManager } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { loadWindow } from "@/components/custom/modal/loading/load-window";
import WindowLoadFailed from "@/components/custom/modal/loading/window-load-failed";
import { renderWithProviders } from "@/test/render";

const CHUNK_ERROR = Object.assign(new Error("Failed to load chunk a.js"), {
  name: "ChunkLoadError",
});

function RealWindow() {
  return <p>real window</p>;
}

beforeEach(() => {
  // Offline, the one automatic reload is skipped, which jsdom could not do.
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
});

afterEach(() => {
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe("loadWindow", () => {
  it("hands over the window that downloaded", async () => {
    const loaded = await loadWindow(async () => ({ default: RealWindow }));

    expect(loaded.default).toBe(RealWindow);
  });

  it("opens a closable message in place of a window that did not download", async () => {
    const onOpenChange = vi.fn();
    const { default: Failed } = await loadWindow<object>(() =>
      Promise.reject(CHUNK_ERROR),
    );
    renderWithProviders(<Failed open onOpenChange={onOpenChange} />);

    expect(
      screen.getByRole("dialog", { name: "Učitavanje nije uspjelo" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovno" }),
    ).toBeInTheDocument();

    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not reload the page for a window that would not open again", async () => {
    const { default: Failed } = await loadWindow<object>(
      () => Promise.reject(CHUNK_ERROR),
      { isInAddress: false },
    );

    expect(Failed).toBe(WindowLoadFailed);
  });

  it("still reports a window whose code is broken", async () => {
    const bug = new TypeError("x is not a function");

    await expect(loadWindow(() => Promise.reject(bug))).rejects.toBe(bug);
  });
});
