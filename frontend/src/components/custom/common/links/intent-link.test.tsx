import type { ComponentProps } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import IntentLink from "@/components/custom/common/links/intent-link";

// Next's own prefetching needs the App Router, so the stand-in shows what the link asks for.
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    prefetch,
    ...props
  }: ComponentProps<"a"> & { prefetch?: boolean }) => (
    <a {...props} data-prefetch={String(prefetch)} />
  ),
}));

function renderLink() {
  render(<IntentLink href="/products/1">Mlijeko</IntentLink>);

  return screen.getByRole("link", { name: "Mlijeko" });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("IntentLink", () => {
  it("loads nothing while it is only in view", () => {
    expect(renderLink()).toHaveAttribute("data-prefetch", "false");
  });

  it("loads the page at once under a finger", () => {
    const link = renderLink();

    fireEvent.touchStart(link);

    expect(link).toHaveAttribute("data-prefetch", "true");
  });

  it("loads the page once the mouse rests on it", () => {
    const link = renderLink();

    fireEvent.pointerEnter(link, { pointerType: "mouse" });
    expect(link).toHaveAttribute("data-prefetch", "false");
    act(() => vi.advanceTimersByTime(50));

    expect(link).toHaveAttribute("data-prefetch", "true");
  });

  it("loads nothing for a mouse that only passes over", () => {
    const link = renderLink();

    fireEvent.pointerEnter(link, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(20));
    fireEvent.pointerLeave(link, { pointerType: "mouse" });
    act(() => vi.advanceTimersByTime(200));

    expect(link).toHaveAttribute("data-prefetch", "false");
  });
});
