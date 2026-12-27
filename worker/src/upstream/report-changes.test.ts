import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { reportApiChanges, reportPriceFileChanges } from "./report-changes.js";

let workDir: string;
const send = vi.fn(async (_changes: { title: string }[]) => true);

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), "worker-upstream-"));
  send.mockClear();
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(workDir, { recursive: true });
});

async function importDay(prices: Record<string, string>) {
  const csvDir = await mkdtemp(join(workDir, "csv-"));

  for (const [chain, header] of Object.entries(prices)) {
    await mkdir(join(csvDir, chain));
    await writeFile(join(csvDir, chain, "prices.csv"), `${header}\r\n1,2\r\n`);
  }

  await reportPriceFileChanges(workDir, csvDir, Object.keys(prices), send);
}

function sentTitles() {
  return send.mock.calls.flatMap(([changes]) =>
    changes.map(({ title }) => title),
  );
}

describe("reportPriceFileChanges", () => {
  it("learns the first day in silence and tells about a change once", async () => {
    await importDay({ konzum: "store_id,price" });
    expect(send).not.toHaveBeenCalled();

    await importDay({ konzum: 'store_id,"price",stock' });
    await importDay({ konzum: "store_id,price,stock" });

    expect(sentTitles()).toEqual(["cijene.dev added prices.csv: stock"]);
  });

  it("tells about an unknown chain once, also after a day without it", async () => {
    await importDay({ konzum: "price", novi: "price" });
    await importDay({ konzum: "price" });
    await importDay({ konzum: "price", novi: "price" });

    expect(sentTitles()).toEqual(["New chain without a name and logo: novi"]);
  });

  it("says nothing about one chain's empty file, but tells when a file is gone from all", async () => {
    await importDay({ konzum: "price", lidl: "price" });
    await importDay({ konzum: "price", lidl: "" });
    await importDay({ konzum: "price", lidl: "price" });
    expect(send).not.toHaveBeenCalled();

    await importDay({ konzum: "", lidl: "" });

    expect(sentTitles()).toEqual(["cijene.dev removed prices.csv"]);
  });

  it("tries again at the next import when the report did not get through", async () => {
    send.mockResolvedValueOnce(false);

    await importDay({ novi: "price" });
    await importDay({ novi: "price" });
    await importDay({ novi: "price" });

    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("reportApiChanges", () => {
  function describeApi(fields: string[]) {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        info: { version: "0.1.0" },
        paths: { "/v0/list": { get: { operationId: "list" } } },
        components: {
          schemas: {
            Archive: {
              properties: Object.fromEntries(fields.map((name) => [name, {}])),
            },
          },
        },
      }),
    );
  }

  it("tells about a field the API gained, and keeps what the price files hold", async () => {
    await importDay({ konzum: "price" });

    describeApi(["date"]);
    await reportApiChanges(workDir, send);
    describeApi(["date", "checksum"]);
    await reportApiChanges(workDir, send);
    await importDay({ konzum: "price,stock" });

    expect(sentTitles()).toEqual([
      "cijene.dev added Archive: checksum",
      "cijene.dev added prices.csv: stock",
    ]);
  });
});
