import { QueryClient } from "@tanstack/react-query";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it, vi } from "vitest";

import { myDigitalCardsQueryOptions } from "@/lib/api/digital-cards/hooks";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import { pruneToCards } from "@/lib/offline/card-photos/card-photo-store";
import { server } from "@/test/msw-server";

vi.mock("@/lib/offline/card-photos/card-photo-store", () => ({
  pruneToCards: vi.fn(async () => undefined),
}));

const FIRST_ACCOUNT = "0b6f3c2e-8a41-4d5e-9f27-3c1a7e5b9d04";
const NEXT_ACCOUNT = "6e1d9b3a-2c4f-4a7e-8b5d-0f3c7a9e1b26";

function serveCards(duringRequest: () => void = () => undefined) {
  server.use(
    http.get("*/api/digital-cards/me", () => {
      duringRequest();
      return HttpResponse.json([]);
    }),
  );
}

afterEach(() => {
  setCacheIdentity(null);
  vi.mocked(pruneToCards).mockClear();
});

describe("loading the cards", () => {
  it("drops the photos of cards the account no longer has", async () => {
    setCacheIdentity(FIRST_ACCOUNT);
    serveCards();

    await new QueryClient().fetchQuery(myDigitalCardsQueryOptions());

    expect(pruneToCards).toHaveBeenCalledWith(FIRST_ACCOUNT, []);
  });

  it("drops no photos when another account signed in during the request", async () => {
    setCacheIdentity(FIRST_ACCOUNT);
    serveCards(() => setCacheIdentity(NEXT_ACCOUNT));

    await new QueryClient().fetchQuery(myDigitalCardsQueryOptions());

    expect(pruneToCards).not.toHaveBeenCalled();
  });
});
