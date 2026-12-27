import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import StoreMapLoader from "@/features/map/components/canvas/loading/store-map-loader";
import { renderWithProviders } from "@/test/render";

const thrown = vi.hoisted(() => ({ error: new Error() }));

vi.mock("next/dynamic", () => ({
  default: () =>
    function FailingMap() {
      throw thrown.error;
    },
}));
vi.mock("@/features/map/components/canvas/still/map-still", () => ({
  default: () => null,
}));
vi.mock("@/features/map/hooks/layout/use-credits-banner-hold", () => ({
  useCreditsBannerHold: () => {},
}));

function renderFailing(error: Error) {
  thrown.error = error;
  renderWithProviders(
    <StoreMapLoader
      stores={[]}
      selected={null}
      onSelect={vi.fn()}
      userLocation={null}
      centerRequest={null}
      initialView={null}
      cover={{ top: 0, bottom: 0, right: 0 }}
      onViewChange={vi.fn()}
    />,
  );
}

describe("StoreMapLoader", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  });

  it("does not blame the browser for a map that did not download", () => {
    renderFailing(
      Object.assign(new Error("Failed to load chunk map.js"), {
        name: "ChunkLoadError",
      }),
    );

    expect(screen.queryByText(/Tvoj preglednik/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Učitaj ponovno" }),
    ).toBeInTheDocument();
  });

  it("names the browser when the map cannot start in it", () => {
    renderFailing(new Error("WebGL2 is not supported"));

    expect(screen.getByText(/Tvoj preglednik/)).toBeInTheDocument();
  });
});
