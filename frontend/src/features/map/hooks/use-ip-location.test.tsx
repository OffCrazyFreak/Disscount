import { act, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useIpLocation } from "@/features/map/hooks/use-ip-location";
import { renderWithProviders } from "@/test/render";

function openedWith(description: string, workerStart: number) {
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([
    {
      workerStart,
      serverTiming: [{ name: "place", description }],
    } as unknown as PerformanceEntry,
  ]);
}

function cloudflareAnswers(header: string | null) {
  const answer = vi.fn(async () => ({
    ok: true,
    headers: new Headers(header ? { "server-timing": header } : {}),
  }));
  vi.stubGlobal("fetch", answer);

  return answer;
}

function Probe() {
  return <output>{JSON.stringify(useIpLocation())}</output>;
}

function shownPlace(container: HTMLElement) {
  return JSON.parse(container.querySelector("output")?.textContent ?? "");
}

describe("useIpLocation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("trusts the place that came with a page from the network", () => {
    openedWith("45.81 15.98", 0);
    const fetched = cloudflareAnswers(null);

    const { container } = renderWithProviders(<Probe />);

    expect(shownPlace(container)).toEqual({ lat: 45.81, lon: 15.98 });
    expect(fetched).not.toHaveBeenCalled();
  });

  it("asks again when the service worker may have kept the page since another town", async () => {
    openedWith("43.51 16.44", 12);
    cloudflareAnswers('sentry-trace;desc="abc", place;desc="45.81 15.98"');

    const { container } = renderWithProviders(<Probe />);

    expect(shownPlace(container)).toEqual({ lat: 43.51, lon: 16.44 });
    await waitFor(() =>
      expect(shownPlace(container)).toEqual({ lat: 45.81, lon: 15.98 }),
    );
  });

  it("keeps the last Croatian place while the visitor is abroad", async () => {
    openedWith("43.51 16.44", 12);
    const fetched = cloudflareAnswers('place;desc="48.2 16.37"');

    const { container } = renderWithProviders(<Probe />);

    await waitFor(() => expect(fetched).toHaveBeenCalled());
    await act(async () => {});
    expect(shownPlace(container)).toEqual({ lat: 43.51, lon: 16.44 });
  });
});
