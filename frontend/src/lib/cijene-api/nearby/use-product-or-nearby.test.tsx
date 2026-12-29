import { waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { expect, it } from "vitest";

import { useProductOrNearby } from "@/lib/cijene-api/nearby/use-product-or-nearby";
import { currentSearchVersion, server } from "@/test/msw-server";
import { renderHookWithProviders } from "@/test/render";

it.each([
  [404, false],
  [500, true],
])(
  "answered with a %i, reports a failed load as %s",
  async (status, hasFailed) => {
    server.use(
      currentSearchVersion,
      http.get(
        "*/api/cijene/products/:ean",
        () => new HttpResponse(null, { status }),
      ),
    );

    const { result } = renderHookWithProviders(() =>
      useProductOrNearby("3850104004421"),
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.hasFailed).toBe(hasFailed);
  },
);
