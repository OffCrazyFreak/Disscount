import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, expect, it } from "vitest";

import { readPrepared, savePrepared } from "./prepared-state.js";
import { EVERYDAY_SEARCHES, LIKELY_SEARCHES } from "./likely-searches.js";
import { prepareSearches, PRICE_FORM } from "./prepare-searches.js";

const SITE = "https://app.example";
const MORNING = new Date("2026-12-28T09:00:00Z");

let server: Server;
let workDir: string;
let asked: { q: string | null; address: string; site: unknown }[];
let answer: (count: number) => { status?: number; cacheControl?: string };
let current: boolean;

beforeEach(async () => {
  asked = [];
  answer = () => ({});
  current = true;
  workDir = await mkdtemp(join(tmpdir(), "worker-prepare-"));
  server = createServer((request, response) => {
    const url = new URL(request.url!, "http://localhost");

    if (url.pathname === "/v1/search/version") {
      response.end(
        JSON.stringify({ rebuiltAt: "2026-12-28 09:00+00", current }),
      );
      return;
    }

    asked.push({
      q: url.searchParams.get("q"),
      address: request.url!,
      site: request.headers.origin,
    });
    const { status = 200, cacheControl = "max-age=300, public" } = answer(
      asked.length,
    );
    response.writeHead(status, { "cache-control": cacheControl }).end("{}");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
});

afterEach(async () => {
  server.close();
  await rm(workDir, { recursive: true, force: true });
});

function prepare(now = MORNING) {
  const { port } = server.address() as AddressInfo;

  return prepareSearches(
    { priceApi: `http://127.0.0.1:${port}`, site: SITE },
    { workDir, now: () => now, gapMs: 0 },
  );
}

it("asks each everyday word once per rebuild, as the web app on our site does", async () => {
  await prepare();
  await prepare();

  expect(asked.map(({ q }) => q)).toEqual(
    LIKELY_SEARCHES.slice(0, EVERYDAY_SEARCHES),
  );
  expect(asked[0]).toEqual({
    q: "mlijeko",
    address: `/v1/search?q=mlijeko&size=100&sort=best&page=0&v=2026-12-28+09%3A00%2B00&f=${PRICE_FORM}`,
    site: SITE,
  });
});

it("stops when newer prices arrive and asks that word again next time", async () => {
  answer = (count) => (count === 3 ? { cacheControl: "private" } : {});

  await prepare();
  expect(asked).toHaveLength(3);

  await prepare();
  expect(asked[3]!.q).toBe(asked[2]!.q);
  expect(asked).toHaveLength(EVERYDAY_SEARCHES + 1);
});

it("gives up after five failures in a row and starts with them next time", async () => {
  answer = (count) => ({ status: count === 1 || count > 2 ? 429 : 200 });

  await prepare();
  expect(asked).toHaveLength(7);

  await prepare();
  expect(asked[7]!.q).toBe(asked[0]!.q);
  expect(asked[8]!.q).toBe(LIKELY_SEARCHES[7]);
  expect(asked[9]!.q).toBe(asked[2]!.q);
});

it("asks nothing while newer prices wait for their search", async () => {
  current = false;

  await prepare();

  expect(asked).toEqual([]);
});

it("names the same answer form as the price API", () => {
  const { info } = JSON.parse(
    readFileSync(
      new URL("../../../../contracts/openapi-v1.json", import.meta.url),
      "utf8",
    ),
  ) as { info: { version: string } };

  expect(PRICE_FORM).toBe(info.version);
});

it("holds about 1,500 different searches in plain spelling", () => {
  expect(EVERYDAY_SEARCHES).toBeGreaterThan(190);
  expect(LIKELY_SEARCHES.length).toBeGreaterThan(1300);
  expect(LIKELY_SEARCHES.every((q) => /^[a-z0-9 ]+$/.test(q))).toBe(true);
});

it("retries an isolated failure without repeating successful searches", async () => {
  answer = (count) => ({ status: count === 1 ? 429 : 200 });
  await prepare();
  await prepare();
  await prepare();
  expect(asked).toHaveLength(EVERYDAY_SEARCHES + 1);
  expect(asked.at(-1)?.q).toBe("mlijeko");
});

it("finishes a daily pass once and retries only missed words for that rebuild", async () => {
  const afternoon = new Date("2026-12-28T15:00:00Z");
  await savePrepared(workDir, {
    version: `2026-12-28 09:00+00|${PRICE_FORM}`,
    ready: LIKELY_SEARCHES.length - 2,
    preparedOn: "2026-12-28",
    wholeListOn: null,
  });
  answer = (count) => ({ status: count === 1 ? 429 : 200 });

  await prepare(afternoon);
  expect((await readPrepared(workDir)).wholeListOn).toBe("2026-12-28");
  await prepare(afternoon);
  expect(asked).toHaveLength(3);
  expect(asked[2]!.q).toBe(asked[0]!.q);
});
