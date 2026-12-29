import { afterEach, describe, expect, it, vi } from "vitest";

const hosted = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cijene-api/client", () => ({ cijeneApiV1Client: hosted }));

const { fetchOwnChains, fetchOwnChainStats, fetchOwnChainStores } =
  await import("@/lib/cijene-api/server/backend/own-chains");

const meta = { version: "2026-12-23|2026-12-23T20:09:31Z" };

function backendAnswers(status: number, body: unknown) {
  vi.stubGlobal("fetch", async () => Response.json(body, { status }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  hosted.get.mockReset();
});

describe("chains from our own prices", () => {
  it("answers in the shapes the app reads", async () => {
    backendAnswers(200, {
      items: [
        {
          chain: "ktc",
          priceDate: "2026-12-23",
          prices: 210_000,
          stores: 35,
          publishedAt: "2026-12-23T20:09:31Z",
        },
      ],
      meta,
    });

    expect((await fetchOwnChains()).data).toEqual({ chains: ["ktc"] });
    expect((await fetchOwnChainStats()).data).toEqual({
      chain_stats: [
        {
          chain_code: "ktc",
          price_date: "2026-12-23",
          price_count: 210_000,
          store_count: 35,
          created_at: "2026-12-23T20:09:31Z",
        },
      ],
    });
    expect(hosted.get).not.toHaveBeenCalled();
  });

  it("lists only the asked chain's stores", async () => {
    const store = {
      type: null,
      address: "Ilica 1",
      city: "Zagreb",
      zipcode: null,
      phone: null,
      lat: null,
      lon: null,
      locationSource: null,
    };
    backendAnswers(200, {
      stores: [
        { chain: "ktc", code: "1", ...store },
        { chain: "spar", code: "2", ...store },
      ],
      meta,
      dguDate: null,
    });

    const { data } = await fetchOwnChainStores("ktc");
    const { locationSource: _, ...shown } = store;

    expect(data).toEqual({
      stores: [{ chain_code: "ktc", code: "1", ...shown }],
    });
  });

  it("asks cijene.dev only before our first import", async () => {
    backendAnswers(503, { code: "error.price.notImported" });
    hosted.get.mockResolvedValue({ data: { chains: ["spar"] } });

    expect((await fetchOwnChains()).data).toEqual({ chains: ["spar"] });

    backendAnswers(500, null);
    await expect(fetchOwnChains()).rejects.toMatchObject({ status: 500 });
  });
});
