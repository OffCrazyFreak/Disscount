import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IUpstreamChange } from "./find-changes.js";
import { sendOutbox } from "./outbox.js";
import { noteApiChanges, notePriceFileChanges } from "./report-changes.js";

const HOUR_MS = 60 * 60 * 1000;

let workDir: string;
let now: Date;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "worker-upstream-"));
  now = new Date("2026-12-27T08:00:00Z");
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(workDir, { recursive: true });
});

function passHours(hours: number) {
  now = new Date(now.getTime() + hours * HOUR_MS);
}

async function importFiles(files: Record<string, string>, chains?: string[]) {
  const csvDir = await mkdtemp(join(workDir, "csv-"));

  for (const [path, header] of Object.entries(files)) {
    const [chain] = path.split("/", 1);
    await mkdir(join(csvDir, chain!), { recursive: true });
    await writeFile(join(csvDir, path), header && `${header}\r\n1,2\r\n`);
  }

  await notePriceFileChanges(
    workDir,
    csvDir,
    chains ?? [
      ...new Set(Object.keys(files).map((path) => path.split("/")[0]!)),
    ],
    now,
  );
}

function importDay(prices: Record<string, string>) {
  return importFiles(
    Object.fromEntries(
      Object.entries(prices).map(([chain, header]) => [
        `${chain}/prices.csv`,
        header,
      ]),
    ),
  );
}

async function sentTitles() {
  const titles: string[] = [];

  await sendOutbox(workDir, async (changes) => {
    titles.push(...changes.map(({ title }) => title));
    return [];
  });

  return titles;
}

describe("notePriceFileChanges", () => {
  it("learns the first day in silence and tells about a change once", async () => {
    await importDay({ konzum: "store_id,price" });
    expect(await sentTitles()).toEqual([]);

    await importDay({ konzum: 'store_id,"price",stock' });
    await importDay({ konzum: "store_id,price,stock" });

    expect(await sentTitles()).toEqual(["cijene.dev added prices.csv: stock"]);
    expect(await sentTitles()).toEqual([]);
  });

  it("tells about an unknown chain once, also after a day without it", async () => {
    await importDay({ konzum: "price", novi: "price" });
    await importDay({ konzum: "price" });
    await importDay({ konzum: "price", novi: "price" });

    expect(await sentTitles()).toEqual([
      "New chain without a name and logo: novi",
    ]);
  });

  it("says nothing about one chain's empty file, but tells when a file is gone from all", async () => {
    await importDay({ konzum: "price", lidl: "price" });
    await importDay({ konzum: "price", lidl: "" });
    await importDay({ konzum: "price", lidl: "price" });
    expect(await sentTitles()).toEqual([]);

    await importDay({ konzum: "", lidl: "" });

    expect(await sentTitles()).toEqual(["cijene.dev removed prices.csv"]);
  });

  it("waits when the other chain that had the file could not be read", async () => {
    await importDay({ konzum: "price", lidl: "price" });
    await importDay({ konzum: "", lidl: "x".repeat(70_000) });

    expect(await sentTitles()).toEqual([]);
  });

  it("tells once when one chain's file stays away for three days", async () => {
    const lidl = { "lidl/prices.csv": "price", "lidl/stores.csv": "city" };
    const konzum = { "konzum/prices.csv": "price" };

    await importFiles({ ...lidl, ...konzum, "konzum/stores.csv": "city" });
    await importFiles({ ...lidl, ...konzum });
    passHours(48);
    await importFiles({ ...lidl, ...konzum });
    expect(await sentTitles()).toEqual([]);

    passHours(24);
    await importFiles({ ...lidl, ...konzum });
    passHours(24);
    await importFiles({ ...lidl, ...konzum });

    expect(await sentTitles()).toEqual(["cijene.dev removed stores.csv"]);
  });

  it("leaves out a chain whose file has no line end where a header should have one", async () => {
    await importDay({ konzum: "price", lidl: "price" });
    await importDay({ konzum: "x".repeat(70_000), lidl: "price,stock" });

    expect(await sentTitles()).toEqual(["cijene.dev added prices.csv: stock"]);
  });
});

describe("sendOutbox", () => {
  it("keeps only what did not get through, also when the change is gone by then", async () => {
    await importDay({ nova: "price", novi: "price" });
    const send = vi.fn(async (changes: IUpstreamChange[]) => changes.slice(1));
    await sendOutbox(workDir, send);

    await importDay({ konzum: "price" });

    expect(send).toHaveBeenCalledOnce();
    expect(await sentTitles()).toEqual([
      "New chain without a name and logo: novi",
    ]);
  });
});

describe("a damaged outbox file", () => {
  it("does not hold up the changes after it", async () => {
    await importDay({ novi: "price" });
    await writeFile(join(workDir, "state", "upstream-outbox", "0.json"), "");

    expect(await sentTitles()).toEqual([
      "New chain without a name and logo: novi",
    ]);
  });
});

describe("noteApiChanges", () => {
  function describeApi(fields: string[], shared: object = {}) {
    // Every field but the first nests one named like the first.
    const properties = Object.fromEntries(
      fields.map((name, n) => [
        name,
        n > 0 ? { properties: { [fields[0]!]: {} } } : {},
      ]),
    );
    const schema = { type: "array", items: { properties } };
    const responses = { 200: { content: { "application/json": { schema } } } };

    vi.stubGlobal("fetch", async () =>
      Response.json({
        info: { version: "0.1.0" },
        paths: { "/v0/list": { ...shared, get: { responses } } },
      }),
    );
  }

  it("tells about a field an answer gained and a parameter shared by a whole path", async () => {
    describeApi(["date"]);
    await noteApiChanges(workDir, now);

    passHours(13);
    describeApi(["date", "checksum"], {
      summary: "Archives",
      parameters: [{ name: "date" }],
    });
    await noteApiChanges(workDir, now);

    expect(await sentTitles()).toEqual([
      "cijene.dev added GET /v0/list: date",
      "cijene.dev added GET /v0/list: answered checksum",
      "cijene.dev added GET /v0/list: answered checksum.date",
    ]);
  });

  it("looks twice a day, and again at the next run after a failure", async () => {
    describeApi(["date"]);
    await noteApiChanges(workDir, now);

    const fetchApi = vi.fn(async () => new Response("", { status: 503 }));
    vi.stubGlobal("fetch", fetchApi);
    await noteApiChanges(workDir, now);
    expect(fetchApi).not.toHaveBeenCalled();

    passHours(13);
    await expect(noteApiChanges(workDir, now)).rejects.toThrow("503");
    await expect(noteApiChanges(workDir, now)).rejects.toThrow("503");
    expect(fetchApi).toHaveBeenCalledTimes(2);
  });
});
