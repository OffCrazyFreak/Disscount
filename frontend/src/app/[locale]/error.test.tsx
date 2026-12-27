import * as Sentry from "@sentry/nextjs";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import RouteError from "@/app/[locale]/error";
import {
  forgetLoadedAhead,
  rememberLoadedAhead,
} from "@/lib/pages-loaded-ahead";
import { renderWithProviders } from "@/test/render";

const { reload } = vi.hoisted(() => ({ reload: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@/lib/sentry/browser/browser-sentry");
// jsdom cannot reload, so the real recovery runs with a recorded reload instead.
vi.mock("@/lib/pwa/chunk-load-recovery", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/pwa/chunk-load-recovery")>();
  return {
    ...actual,
    reloadAfterChunkLoadError: (error: unknown) =>
      actual.reloadAfterChunkLoadError(error, reload),
  };
});

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/products/1",
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

function serverError() {
  return Object.assign(new Error("Server Components render failed"), {
    digest: "4242",
  });
}

describe("RouteError", () => {
  it("shows the Croatian copy and moves focus to the heading", () => {
    renderWithProviders(<RouteError error={serverError()} retry={vi.fn()} />);

    const heading = screen.getByRole("heading", {
      name: "Ups, ova stranica se spotaknula",
    });
    expect(heading).toHaveFocus();
    expect(screen.getByRole("link", { name: "Na početnu" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(screen.queryByText(/4242/)).not.toBeInTheDocument();
  });

  it("retries the segment", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    renderWithProviders(<RouteError error={serverError()} retry={retry} />);

    await user.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));

    expect(retry).toHaveBeenCalledOnce();
  });

  it("asks again once for a page that failed before the tap", () => {
    const retry = vi.fn();
    rememberLoadedAhead("/products/1?from=list");

    const { rerender } = renderWithProviders(
      <RouteError error={serverError()} retry={retry} />,
    );
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();

    rerender(<RouteError error={serverError()} retry={retry} />);
    expect(screen.getByRole("heading")).toBeInTheDocument();
    expect(retry).toHaveBeenCalledOnce();
  });

  it("shows a crash in the browser at once, even on a page loaded before the tap", () => {
    const retry = vi.fn();
    rememberLoadedAhead("/products/1");

    renderWithProviders(
      <RouteError error={new Error("crash")} retry={retry} />,
    );

    expect(screen.getByRole("heading")).toBeInTheDocument();
    expect(retry).not.toHaveBeenCalled();
    forgetLoadedAhead("/products/1");
  });

  it("reports the error to Sentry with the digest as a tag", () => {
    const error = serverError();
    renderWithProviders(<RouteError error={error} retry={vi.fn()} />);

    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { digest: "4242" },
    });
  });

  it("reports a thrown non-Error value without tags", () => {
    renderWithProviders(<RouteError error="boom" retry={vi.fn()} />);

    expect(Sentry.captureException).toHaveBeenCalledWith("boom", undefined);
  });

  it("reloads once instead of reporting a chunk left behind by a deploy", () => {
    vi.mocked(Sentry.captureException).mockClear();
    const error = Object.assign(new Error("Loading chunk 6506 failed."), {
      name: "ChunkLoadError",
    });

    renderWithProviders(<RouteError error={error} retry={vi.fn()} />);

    expect(reload).toHaveBeenCalledOnce();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});
