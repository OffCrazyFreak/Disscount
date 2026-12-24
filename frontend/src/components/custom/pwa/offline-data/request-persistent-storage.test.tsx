import { render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RequestPersistentStorage from "@/components/custom/pwa/offline-data/request-persistent-storage";

const persist = vi.fn(async () => false);
const persisted = vi.fn(async () => false);

function visitWith(userAgent: string) {
  vi.stubGlobal("navigator", { userAgent, storage: { persist, persisted } });
  render(<RequestPersistentStorage />);
}

describe("asking the browser to keep the app's data on every visit", () => {
  beforeEach(() => {
    persist.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it("happens where the browser decides silently", async () => {
    visitWith("Mozilla/5.0 Chrome/150.0 Safari/537.36");

    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
  });

  it("does not happen in Firefox, which would show a popup each time", () => {
    visitWith("Mozilla/5.0 (X11; Linux x86_64; rv:161.0) Firefox/161.0");

    expect(persist).not.toHaveBeenCalled();
  });
});
