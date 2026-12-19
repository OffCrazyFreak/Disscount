import { createServer, type Server } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { downloadArchive } from "./download.js";

vi.mock("node:timers/promises", () => ({ setTimeout: async () => {} }));

const body = Buffer.from("0123456789".repeat(1000));
let server: Server;
let url: string;
let dir: string;
let requests: (string | undefined)[];
let busyAnswers: number;

beforeEach(async () => {
  requests = [];
  busyAnswers = 0;
  dir = await mkdtemp(join(tmpdir(), "worker-download-"));
  server = createServer((request, response) => {
    const range = request.headers.range;
    requests.push(range);

    if (!range) {
      // The first answer drops the connection halfway, as a flaky upstream would.
      response.writeHead(200, { "content-length": body.length, etag: '"v1"' });
      response.write(body.subarray(0, 4000));
      setTimeout(() => response.destroy(), 20);
      return;
    }

    if (busyAnswers > 0) {
      busyAnswers -= 1;
      response.writeHead(503).end();
      return;
    }

    const start = Number(/bytes=(\d+)-/.exec(range)![1]);
    response.writeHead(206, {
      "content-length": body.length - start,
      etag: '"v1"',
    });
    response.end(body.subarray(start));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/a.zip`;
});

afterEach(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

describe("downloadArchive", () => {
  it("resumes a dropped download from where it stopped", async () => {
    const path = join(dir, "a.zip");

    const result = await downloadArchive(
      {
        date: "2026-12-06",
        url,
        size: body.length,
        updated: "2026-12-06T11:07:00+01:00",
      },
      path,
    );

    expect(await readFile(path)).toEqual(body);
    expect(result.etag).toBe('"v1"');
    expect(requests).toEqual([undefined, "bytes=4000-"]);
  });

  it("gives up at once when the archive no longer matches the list", async () => {
    const path = join(dir, "a.zip");
    const republished = {
      date: "2026-12-06",
      url,
      size: body.length + 1,
      updated: "2026-12-06T11:07:00+01:00",
    };

    await expect(downloadArchive(republished, path)).rejects.toThrow(
      "the list says",
    );
    expect(requests).toEqual([undefined, "bytes=4000-"]);
  });

  it("keeps the downloaded part when the server is busy for a moment", async () => {
    const path = join(dir, "a.zip");
    busyAnswers = 1;

    await downloadArchive(
      {
        date: "2026-12-06",
        url,
        size: body.length,
        updated: "2026-12-06T11:07:00+01:00",
      },
      path,
    );

    expect(await readFile(path)).toEqual(body);
    expect(requests).toEqual([undefined, "bytes=4000-", "bytes=4000-"]);
  });
});
