import { http, HttpResponse } from "msw/http";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { server } from "@/test/msw-server";

// Named .tsx only for the jsdom project, as these reads run in the browser.

const captureException = vi.hoisted(() => vi.fn());

vi.mock("@sentry/nextjs", () => ({ captureException }));
vi.mock("@/lib/sentry/browser/browser-sentry");

const API = "https://api.example";
// The browser hides an answer from another address without it, as it does a gateway error.
const CORS = { "Access-Control-Allow-Origin": "*" };
const VERSION = { rebuiltAt: "2026-12-24T03:57:08Z", current: true };

async function searchVersion() {
  const { getSearchVersion } = await import("@/lib/cijene-api/queries");

  return getSearchVersion();
}

function ourRouteAnswers() {
  const asked = vi.fn();
  server.use(
    http.get("*/api/cijene/search-version", () => {
      asked();
      return HttpResponse.json(VERSION);
    }),
  );

  return asked;
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", API);
  captureException.mockReset();
});

describe("readPrices", () => {
  it("asks the price API alone, without anything that needs a preflight", async () => {
    const ourRoute = ourRouteAnswers();
    const headers: string[] = [];
    server.use(
      http.get(`${API}/v1/search/version`, ({ request }) => {
        headers.push(...request.headers.keys());
        return HttpResponse.json(VERSION, { headers: CORS });
      }),
    );

    expect(await searchVersion()).toEqual(VERSION);
    expect(ourRoute).not.toHaveBeenCalled();
    expect(
      headers.filter((name) => /^(content-type|authorization|x-)/.test(name)),
    ).toEqual([]);
  });

  it.each([
    ["it cannot be reached", () => HttpResponse.error()],
    [
      "it has no prices yet",
      () => HttpResponse.json({}, { status: 503, headers: CORS }),
    ],
    [
      "it answers in another shape",
      () => HttpResponse.json({ other: 1 }, { headers: CORS }),
    ],
  ])("asks our own route when %s", async (_, answer) => {
    const ourRoute = ourRouteAnswers();
    server.use(http.get(`${API}/v1/search/version`, answer));

    expect(await searchVersion()).toEqual(VERSION);
    expect(ourRoute).toHaveBeenCalledOnce();
  });

  it("leaves an address that cannot be reached alone for a minute", async () => {
    ourRouteAnswers();
    const tried = vi.fn();
    server.use(
      http.get(`${API}/v1/search/version`, () => {
        tried();
        return HttpResponse.error();
      }),
    );
    vi.useFakeTimers({ toFake: ["Date"] });

    try {
      await searchVersion();
      await searchVersion();
      expect(tried).toHaveBeenCalledTimes(1);

      vi.setSystemTime(Date.now() + 61_000);
      await searchVersion();
      expect(tried).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports an answer it does not know once, and no outage", async () => {
    ourRouteAnswers();
    server.use(
      http.get(`${API}/v1/search/version`, () =>
        HttpResponse.json({}, { status: 503, headers: CORS }),
      ),
    );
    await searchVersion();
    expect(captureException).not.toHaveBeenCalled();

    server.use(
      http.get(`${API}/v1/search/version`, () =>
        HttpResponse.json({ other: 1 }, { headers: CORS }),
      ),
    );
    await searchVersion();
    await searchVersion();
    expect(captureException).toHaveBeenCalledOnce();
  });

  it("keeps a refusal, so a busy moment never doubles the load", async () => {
    const ourRoute = ourRouteAnswers();
    server.use(
      http.get(`${API}/v1/search/version`, () =>
        HttpResponse.json({}, { status: 429, headers: CORS }),
      ),
    );

    await expect(searchVersion()).rejects.toMatchObject({
      response: { status: 429 },
    });
    expect(ourRoute).not.toHaveBeenCalled();
  });

  it("asks our own route while no address is set", async () => {
    vi.stubEnv("NEXT_PUBLIC_PRICE_API_URL", "");
    const ourRoute = ourRouteAnswers();

    expect(await searchVersion()).toEqual(VERSION);
    expect(ourRoute).toHaveBeenCalledOnce();
  });
});
