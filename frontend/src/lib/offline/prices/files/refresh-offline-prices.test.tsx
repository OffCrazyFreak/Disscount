import { createHash } from "node:crypto";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IHeldPrices } from "@/lib/offline/prices/files/price-files-store";
import { refreshOfflinePrices } from "@/lib/offline/prices/files/refresh-offline-prices";
import { server } from "@/test/msw-server";

const db = new Map<string, unknown>();
let refuses: ((key: string) => boolean) | undefined;

vi.mock("@/lib/env", async (original) => ({
  ...(await original<typeof import("@/lib/env")>()),
  clientEnv: { NEXT_PUBLIC_PRICE_API_URL: "https://api.example" },
}));

vi.mock("idb-keyval", () => ({
  createStore: () => "store",
  get: async (key: string) => db.get(key),
  set: async (key: string, value: unknown) => {
    if (refuses?.(key)) throw new DOMException("full", "QuotaExceededError");
    db.set(key, value);
  },
  keys: async () => [...db.keys()],
  delMany: async (keys: string[]) => keys.forEach((key) => db.delete(key)),
  clear: async () => db.clear(),
}));

const headers = { "Access-Control-Allow-Origin": "*" };
const DAY = 24 * 60 * 60 * 1000;

function named(content: string) {
  return createHash("sha256").update(content).digest("base64url").slice(0, 22);
}

const requested: string[] = [];

function serve(day: string, squares: string[], damaged?: string) {
  const files = new Map(
    ["shared", ...squares].map((name) => [named(`${name} ${day}`), name]),
  );

  server.use(
    http.get("https://api.example/v1/offline/:file", ({ params }) => {
      const file = String(params.file);

      if (file === "manifest.json") {
        return HttpResponse.json(
          {
            form: 1,
            writtenAt: day,
            names: { shared: [named(`shared ${day}`), 10], recent: null },
            squares: Object.fromEntries(
              squares.map((square) => [
                square,
                { prices: [named(`${square} ${day}`), 10], names: null },
              ]),
            ),
          },
          { headers },
        );
      }

      const name = files.get(file);
      requested.push(`${name} ${day}`);

      return HttpResponse.arrayBuffer(
        new TextEncoder().encode(
          name === damaged ? "damaged" : `${name} ${day}`,
        ).buffer,
        { headers },
      );
    }),
  );
}

function held() {
  return db.get("held") as IHeldPrices | undefined;
}

describe("keeping prices on the phone", () => {
  beforeEach(() => {
    db.clear();
    requested.length = 0;
    refuses = undefined;
    vi.spyOn(Date, "now").mockReturnValue(100 * DAY);
  });

  afterEach(() => vi.restoreAllMocks());

  it("downloads the wanted squares once, then a day later the new ones instead", async () => {
    serve("monday", ["1_1", "2_2"]);
    await refreshOfflinePrices(["1_1", "9_9"]);
    await refreshOfflinePrices(["1_1"]);

    expect(requested).toEqual(["shared monday", "1_1 monday"]);
    expect(held()).toMatchObject({ writtenAt: "monday", bytes: 20 });

    vi.mocked(Date.now).mockReturnValue(101 * DAY);
    serve("tuesday", ["1_1"]);
    await refreshOfflinePrices(["1_1"]);

    expect(held()?.prices).toEqual([named("1_1 tuesday")]);
    expect([...db.keys()].sort()).toEqual(
      ["held", named("1_1 tuesday"), named("shared tuesday")].sort(),
    );
  });

  it("keeps yesterday's prices when a file comes damaged", async () => {
    serve("monday", ["1_1"]);
    await refreshOfflinePrices(["1_1"]);

    vi.mocked(Date.now).mockReturnValue(101 * DAY);
    serve("tuesday", ["1_1"], "1_1");
    await expect(refreshOfflinePrices(["1_1"])).rejects.toThrow("damaged");

    expect(held()?.prices).toEqual([named("1_1 monday")]);
    expect(db.has(named("1_1 monday"))).toBe(true);
  });

  it("adds a new place at once and drops it two weeks after the last visit", async () => {
    serve("monday", ["1_1", "2_2"]);
    await refreshOfflinePrices(["1_1"]);
    await refreshOfflinePrices(["2_2", "1_1"]);
    expect(held()?.prices).toHaveLength(2);

    vi.mocked(Date.now).mockReturnValue(105 * DAY);
    await refreshOfflinePrices(["1_1"]);
    expect(held()?.prices).toHaveLength(2);

    vi.mocked(Date.now).mockReturnValue(115 * DAY);
    await refreshOfflinePrices(["1_1"]);
    expect(held()?.prices).toEqual([named("1_1 monday")]);
  });

  it("gives its room back when the phone is full", async () => {
    serve("monday", ["1_1"]);
    refuses = (key) => key === named("1_1 monday");

    await expect(refreshOfflinePrices(["1_1"])).rejects.toThrow("full");
    expect(db.size).toBe(0);
  });
});
