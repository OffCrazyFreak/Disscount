import { screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it } from "vitest";

import PhotoQueueTab from "@/app/[locale]/dashboard/components/product-photos/photo-queue-tab";
import PhotoManager from "@/components/custom/product-photos/manager/photo-manager";
import hr from "@/i18n/messages/hr";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

function withoutRetries() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

beforeEach(() => {
  server.use(
    http.get("*/api/admin/product-images/*", () =>
      HttpResponse.json({ status: 500 }, { status: 500 }),
    ),
    http.get("*/api/admin/product-images", () =>
      HttpResponse.json({ status: 500 }, { status: 500 }),
    ),
  );
});

describe("admin photos that did not load", () => {
  it("does not say the queue is done", async () => {
    renderWithProviders(<PhotoQueueTab />, { queryClient: withoutRetries() });

    expect(
      await screen.findByText(hr.common.loadFailed.title),
    ).toBeInTheDocument();
    expect(screen.queryByText(hr.productPhotos.queue.empty)).toBeNull();
    expect(screen.queryByText(/0 proizvoda/)).toBeNull();
  });

  it("does not load a product's photos forever", async () => {
    renderWithProviders(
      <PhotoManager ean="3850000000015" fallbackName="Maslac" />,
      { queryClient: withoutRetries() },
    );

    expect(
      await screen.findByText(hr.common.loadFailed.title),
    ).toBeInTheDocument();
  });
});
