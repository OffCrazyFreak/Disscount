import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IHeldPrices } from "@/lib/offline/prices/files/price-files-store";
import {
  deleteOfflinePrices,
  refreshOfflinePrices,
} from "@/lib/offline/prices/files/refresh-offline-prices";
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
  getMany: async (keys: string[]) => keys.map((key) => db.get(key)),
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

let isOff = false;

function refresh(wanted: string[], force = false) {
  return refreshOfflinePrices({ wanted, force, isOff: () => isOff });
}

const requested: string[] = [];

function serve(day: string, squares: string[], damaged?: string, bytes = 10) {
  const files = new Map(
    ["shared", ...squares].map((name) => [named(`${name} ${day}`), name]),
  );

  server.use(
    http.get("https://api.example/v1/offline/:file", ({ params }) => {
      const file = String(params.file);

      if (file === "manifest-1.json") {
        return HttpResponse.json(
          {
            form: 1,
            version: day,
            names: [named(`shared ${day}`), 10],
            squares: Object.fromEntries(
              squares.map((square) => [
                square,
                {
                  prices: [named(`${square} ${day}`), bytes],
                  names: null,
                },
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
    isOff = false;
    vi.spyOn(Date, "now").mockReturnValue(100 * DAY);
  });

  afterEach(() => vi.restoreAllMocks());

  it("downloads the wanted squares once, then a day later the new ones instead", async () => {
    serve("monday", ["1_1", "2_2"]);
    await refresh(["1_1", "9_9"]);
    await refresh(["1_1"]);

    expect(requested).toEqual(["shared monday", "1_1 monday"]);
    expect(held()).toMatchObject({ day: "monday" });
    expect(held()?.bytes).toBeGreaterThan(0);

    vi.mocked(Date.now).mockReturnValue(101 * DAY);
    serve("tuesday", ["1_1"]);
    await refresh(["1_1"]);

    expect(held()?.prices).toEqual([named("1_1 tuesday")]);
    expect([...db.keys()].sort()).toEqual(
      ["held", named("1_1 tuesday"), named("shared tuesday")].sort(),
    );
  });

  it("gets only the change when it holds the last day's file, and the whole file when that fails", async () => {
    const example = JSON.parse(
      readFileSync("../contracts/offline-prices.json", "utf8"),
    ) as { patch: { old: string; next: string; file: string } };
    const { old, next, file } = example.patch;
    const patch = new Uint8Array(Buffer.from(file, "base64"));
    const change = `${named(next)}.${named(old)}`;
    const asked: string[] = [];
    const onChange = vi.fn();

    function serveDay(content: string) {
      server.use(
        http.get("https://api.example/v1/offline/:file", ({ params }) => {
          const name = String(params.file);

          if (name === "manifest-1.json") {
            return HttpResponse.json(
              {
                form: 1,
                version: "day",
                names: [named("names"), 1],
                squares: {
                  "1_1": {
                    prices: [named(content), 10],
                    names: null,
                  },
                },
              },
              { headers },
            );
          }

          asked.push(name);
          if (name === change) onChange();
          if (name.includes(".") && name !== change) {
            return new HttpResponse(null, { status: 404, headers });
          }

          const body = { [change]: patch, [named("names")]: "names" }[name];

          return HttpResponse.arrayBuffer(
            new Uint8Array(Buffer.from(body ?? content)).buffer,
            { headers },
          );
        }),
      );
    }

    function holdOld() {
      db.set("held", { ...held(), byContent: { "1_1": named(old) } });
    }

    serveDay(old);
    await refresh(["1_1"]);
    serveDay(next);
    await refresh(["1_1"], true);

    expect(asked).toEqual([named("names"), named(old), change]);
    expect(held()?.prices).toEqual([named(next)]);

    // A phone whose kept file is not the one the change starts from.
    db.set(named(old), {
      isPacked: false,
      content: new TextEncoder().encode("something else entirely").buffer,
    });
    db.delete(named(next));
    holdOld();
    await refresh(["1_1"], true);

    expect(asked.slice(3)).toEqual([change, named(next)]);

    // Switched off while the change downloads, which must not start the whole file instead.
    db.delete(named(next));
    db.set(named(old), {
      isPacked: false,
      content: new Uint8Array(Buffer.from(old)).buffer,
    });
    holdOld();
    onChange.mockImplementation(() => void deleteOfflinePrices());
    await expect(refresh(["1_1"], true)).rejects.toThrow();

    expect(asked.slice(5)).toEqual([change]);
  });

  it("keeps yesterday's prices when a file comes damaged", async () => {
    serve("monday", ["1_1"]);
    await refresh(["1_1"]);

    vi.mocked(Date.now).mockReturnValue(101 * DAY);
    serve("tuesday", ["1_1"], "1_1");
    await expect(refresh(["1_1"])).rejects.toThrow("damaged");

    expect(held()?.prices).toEqual([named("1_1 monday")]);
    expect(db.has(named("1_1 monday"))).toBe(true);
  });

  it("adds a new place at once and drops it two weeks after the last visit", async () => {
    serve("monday", ["1_1", "2_2"]);
    await refresh(["1_1"]);
    await refresh(["2_2", "1_1"]);
    expect(held()?.prices).toHaveLength(2);

    vi.mocked(Date.now).mockReturnValue(105 * DAY);
    await refresh(["1_1"]);
    expect(held()?.prices).toHaveLength(2);

    vi.mocked(Date.now).mockReturnValue(115 * DAY);
    await refresh(["1_1"]);
    expect(held()?.prices).toEqual([named("1_1 monday")]);
  });

  it("checks stored sizes before publishing a copy", async () => {
    serve("monday", ["1_1", "2_2"]);
    const stored = await import("./price-files-store");
    vi.spyOn(stored, "storedSizes").mockResolvedValueOnce(
      new Map([
        [named("shared monday"), 10],
        [named("1_1 monday"), 10],
        [named("2_2 monday"), 40_000_000],
      ]),
    );
    await refresh(["1_1", "2_2"]);
    expect(held()?.prices).toEqual([named("1_1 monday")]);
    expect(held()?.leftOut).toEqual(["2_2"]);
    expect(db.has(named("2_2 monday"))).toBe(false);
  });

  it("frees rejected files before fetching another area but keeps the published copy", async () => {
    serve("sunday", ["1_1"]);
    await refresh(["1_1"]);
    serve("monday", ["1_1", "2_2", "3_3"], undefined, 16_000_000);
    const stored = await import("./price-files-store");
    vi.spyOn(stored, "storedSizes").mockResolvedValueOnce(
      new Map([
        [named("shared monday"), 10],
        [named("1_1 monday"), 12_000_000],
        [named("2_2 monday"), 32_000_000],
      ]),
    );
    refuses = (key) =>
      key === named("3_3 monday") &&
      (db.has(named("2_2 monday")) || !db.has(named("1_1 sunday")));
    await refresh(["1_1", "2_2", "3_3"], true);
    expect(held()?.prices).toEqual([named("1_1 monday"), named("3_3 monday")]);
    expect(held()?.leftOut).toEqual(["2_2"]);
  });

  it("gives its room back when the phone is full, and does not try again at once", async () => {
    serve("monday", ["1_1"]);
    refuses = (key) => key === named("1_1 monday");
    await refresh(["1_1"]);

    expect([...db.keys()]).toEqual(["held"]);
    expect(held()?.prices).toEqual([]);
    expect(held()?.noSpace).toBe(true);

    requested.length = 0;
    await refresh(["1_1"]);
    expect(requested).toEqual([]);
  });

  it("remembers a full phone in this tab when even the warning cannot be stored", async () => {
    const { readHeld } = await import("./price-files-store");
    serve("monday", ["1_1"]);
    refuses = () => true;
    await refresh(["1_1"]);
    expect((await readHeld())?.noSpace).toBe(true);
    requested.length = 0;
    await refresh(["1_1"]);
    expect(requested).toEqual([]);
    refuses = undefined;
    await refresh(["1_1"], true);
    expect((await readHeld())?.prices).toHaveLength(1);
    expect((await readHeld())?.noSpace).toBeUndefined();
  });

  it("keeps no names or price date for a place without stores", async () => {
    serve("monday", ["1_1"]);
    await refresh(["1_1"]);
    requested.length = 0;
    await refresh(["2_2"], true);
    expect(requested).toEqual([]);
    expect([...db.keys()]).toEqual(["held"]);
    expect(held()).toMatchObject({ day: "", noSpace: false, prices: [] });
    const files = await import("./fetch-price-files");
    const manifest = vi.spyOn(files, "fetchManifest");
    await refresh(["2_2"]);
    expect(manifest).not.toHaveBeenCalled();
  });

  it("uses a copy saved in another tab after the warning did not fit", async () => {
    const { readHeld } = await import("./price-files-store");
    serve("monday", ["1_1"]);
    await refresh(["1_1"]);
    const copy = new Map(db);
    serve("tuesday", ["2_2"]);
    refuses = () => true;
    await refresh(["2_2"], true);
    expect((await readHeld())?.noSpace).toBe(true);

    for (const [key, value] of copy) db.set(key, value);
    expect((await readHeld())?.prices).toHaveLength(1);
    db.clear();
    expect(await readHeld()).toBeUndefined();
  });

  it("keeps nothing of a download that was switched off on its way", async () => {
    serve("monday", ["1_1", "2_2"]);
    server.events.on("response:mocked", ({ request }) => {
      if (request.url.endsWith(named("1_1 monday"))) isOff = true;
    });

    await refresh(["1_1", "2_2"]);
    await deleteOfflinePrices();
    server.events.removeAllListeners();

    expect(requested).not.toContain("2_2 monday");
    expect(db.size).toBe(0);
  });

  it("downloads nothing new once no place is left, and keeps what is there for its two weeks", async () => {
    serve("monday", ["1_1"]);
    await refresh(["1_1"]);

    requested.length = 0;
    vi.mocked(Date.now).mockReturnValue(102 * DAY);
    serve("wednesday", ["1_1"]);
    await refresh([]);

    // By hand too, while the position does not answer.
    await refresh([], true);

    expect(requested).toEqual([]);
    expect(held()?.day).toBe("monday");
    expect(db.has(named("1_1 monday"))).toBe(true);
  });

  it("forgets everything two weeks after the last place was unpinned", async () => {
    serve("monday", ["1_1"]);
    await refresh(["1_1"]);

    vi.mocked(Date.now).mockReturnValue(102 * DAY);
    await refresh([]);
    expect(held()?.prices).toHaveLength(1);

    vi.mocked(Date.now).mockReturnValue(120 * DAY);
    await refresh([]);
    expect(db.size).toBe(0);
  });
});
