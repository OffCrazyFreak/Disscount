import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import HealthStatus from "@/app/[locale]/statistics/components/health-status";
import ChainList from "@/app/[locale]/statistics/components/stores-list";
import hr from "@/i18n/messages/hr";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const fails = vi.hoisted(() => ({ requests: 0 }));

function failing() {
  fails.requests += 1;
  return HttpResponse.json({ status: 400 }, { status: 400 });
}

function withoutRetries() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

beforeEach(() => {
  fails.requests = 0;
  server.use(http.get("*/api/cijene/*", failing));
});

describe("statistics that did not load", () => {
  it("does not say there are no chains, and asks again on a tap", async () => {
    renderWithProviders(<ChainList />, { queryClient: withoutRetries() });
    const retry = await screen.findByRole("button", {
      name: hr.common.loadFailed.retry,
    });

    expect(screen.queryByText(hr.statistics.chains.empty)).toBeNull();

    const before = fails.requests;
    await userEvent.click(retry);
    expect(fails.requests).toBeGreaterThan(before);
  });

  it("says the price service could not be checked, not that it is down", async () => {
    renderWithProviders(<HealthStatus />, { queryClient: withoutRetries() });

    // The query asks once more by itself first.
    expect(
      await screen.findByText(hr.statistics.health.error, undefined, {
        timeout: 4000,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(hr.statistics.health.unavailable)).toBeNull();
  });

  it("does not keep calling the price service available once a check fails", async () => {
    const queryClient = withoutRetries();
    server.use(
      http.get("*/api/cijene/*", () => HttpResponse.json({ status: "ok" })),
    );
    renderWithProviders(<HealthStatus />, { queryClient });
    expect(
      await screen.findByText(hr.statistics.health.available),
    ).toBeInTheDocument();

    server.use(http.get("*/api/cijene/*", failing));
    void queryClient.refetchQueries();

    expect(
      await screen.findByText(hr.statistics.health.error, undefined, {
        timeout: 4000,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(hr.statistics.health.available)).toBeNull();
  });
});
