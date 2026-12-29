import { useEffect } from "react";
import { QueryClient } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderWithProviders } from "@/test/render";

const probe = vi.hoisted(() => ({
  webgl2: true,
  mapError: null as unknown,
  hasStyle: true,
}));

vi.mock("maplibre-gl", () => ({ setWorkerUrl: vi.fn(), prewarm: vi.fn() }));
vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("@/features/map/utils/canvas/map-style", () => ({
  loadMapStyle: async () => {
    if (!probe.hasStyle) throw new Error("Map style failed with 503");
    return { version: 8, sources: {}, layers: [] };
  },
}));
vi.mock(
  "@/features/map/utils/canvas/webgl-support",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    canUseWebGL2: () => probe.webgl2,
  }),
);
// Stands in for react-map-gl, which reports a constructor failure through onError instead of throwing.
vi.mock("@/features/map/components/canvas/store-map-view", () => ({
  default: function FakeView({
    onMapError,
  }: {
    onMapError: (event: { error: unknown }) => void;
  }) {
    useEffect(() => {
      if (probe.mapError) onMapError({ error: probe.mapError });
    }, [onMapError]);

    return <div>live map</div>;
  },
}));

const { default: StoreMap } =
  await import("@/features/map/components/canvas/store-map");

const props = {
  stores: [],
  selected: null,
  onSelect: vi.fn(),
  userLocation: null,
  centerRequest: null,
  initialView: null,
  cover: { top: 0, bottom: 0, right: 0 },
  onViewChange: vi.fn(),
  isDrawn: true,
  onDrawn: vi.fn(),
};

beforeEach(() => {
  probe.webgl2 = true;
  probe.mapError = null;
  probe.hasStyle = true;
});

describe("StoreMap", () => {
  it("explains a browser that refuses WebGL2 instead of a blank map", async () => {
    probe.webgl2 = false;

    renderWithProviders(<StoreMap {...props} />);

    expect(
      await screen.findByText(/isključio grafičko ubrzanje/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Učitaj ponovno" }),
    ).toBeVisible();
    expect(screen.queryByText("live map")).not.toBeInTheDocument();
  });

  it("explains a WebGL2 failure the map reports after the check passed", async () => {
    const error = new Error("WebGL2 is required");
    error.name = "GPUInitializationError";
    probe.mapError = error;

    renderWithProviders(<StoreMap {...props} />);

    expect(
      await screen.findByText(/isključio grafičko ubrzanje/),
    ).toBeInTheDocument();
  });

  it("draws the map once its style loads on another try", async () => {
    probe.hasStyle = false;
    renderWithProviders(<StoreMap {...props} />, {
      queryClient: new QueryClient({
        defaultOptions: { queries: { retry: false } },
      }),
    });
    const retry = await screen.findByRole("button", {
      name: "Pokušaj ponovno",
    });

    probe.hasStyle = true;
    await userEvent.click(retry);

    expect(await screen.findByText("live map")).toBeInTheDocument();
  });

  it("keeps the map for other map errors, and logs them", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    probe.mapError = new Error("Failed to fetch a tile");

    renderWithProviders(<StoreMap {...props} />);

    expect(await screen.findByText("live map")).toBeInTheDocument();
    expect(logged).toHaveBeenCalledWith(probe.mapError);
    logged.mockRestore();
  });
});
