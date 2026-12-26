import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import RelativeTime from "@/components/custom/common/display/relative-time";
import { renderWithProviders } from "@/test/render";

afterEach(() => vi.useRealTimers());

describe("RelativeTime", () => {
  it("moves on while the page stays open", () => {
    vi.useFakeTimers({ now: new Date("2026-12-24T10:00:00Z") });
    renderWithProviders(<RelativeTime value="2026-12-24T09:55:00" />);
    expect(screen.getByText("prije 5 minuta")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(10 * 60_000));

    expect(screen.getByText("prije 15 minuta")).toBeInTheDocument();
  });
});
