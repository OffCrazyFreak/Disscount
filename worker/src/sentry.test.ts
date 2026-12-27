import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";

import { afterEach, describe, expect, it } from "vitest";

import { sendChanges, startSentry } from "./sentry.js";

let server: Server | undefined;

afterEach(() => server?.close());

async function receiveEvents(status = 200) {
  const events: Record<string, unknown>[] = [];

  server = createServer(async (request, response) => {
    const lines = (await text(request)).split("\n");
    const header = lines.findIndex((line) => line.includes('"type":"event"'));
    if (header >= 0) events.push(JSON.parse(lines[header + 1]!));
    response.writeHead(status).end("{}");
  });
  await new Promise<void>((listening) => server!.listen(0, listening));

  const { port } = server.address() as AddressInfo;

  return { events, dsn: `http://key@127.0.0.1:${port}/1` };
}

describe("sendChanges", () => {
  it("has sent every change, at the level Sentry emails about, before it returns", async () => {
    const { events, dsn } = await receiveEvents();
    startSentry({ SENTRY_DSN: dsn, SENTRY_ENVIRONMENT: "development" });

    const sent = await sendChanges([
      { title: "New chain without a name and logo: novi", sources: ["novi"] },
    ]);

    expect(sent).toBe(true);
    expect(events).toMatchObject([
      {
        message: "New chain without a name and logo: novi",
        level: "error",
        fingerprint: ["New chain without a name and logo: novi", "novi"],
        environment: "development",
        tags: { service: "worker" },
        extra: { sources: ["novi"] },
      },
    ]);
  });

  it("counts as not sent when Sentry refuses it or is not set up", async () => {
    const { events, dsn } = await receiveEvents(429);
    startSentry({ SENTRY_DSN: dsn });

    expect(await sendChanges([{ title: "x", sources: [] }])).toBe(false);
    expect(events).toHaveLength(1);

    startSentry({});

    expect(await sendChanges([{ title: "x", sources: [] }])).toBe(false);
  });
});
