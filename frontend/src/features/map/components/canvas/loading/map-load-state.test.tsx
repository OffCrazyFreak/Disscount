import { onlineManager } from "@tanstack/react-query";
import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import MapLoadState from "@/features/map/components/canvas/loading/map-load-state";
import { renderWithProviders } from "@/test/render";

afterEach(() => act(() => onlineManager.setOnline(true)));

describe("MapLoadState", () => {
  it("says the stores come back online instead of loading forever offline", () => {
    act(() => onlineManager.setOnline(false));
    renderWithProviders(<MapLoadState status="pending" onRetry={vi.fn()} />);

    expect(
      screen.getByText("Trgovine će se pojaviti kad se spojiš na internet."),
    ).toBeInTheDocument();
  });

  it("shows loading while online", () => {
    renderWithProviders(<MapLoadState status="pending" onRetry={vi.fn()} />);

    expect(screen.getByText("Učitavam trgovine...")).toBeInTheDocument();
  });
});
