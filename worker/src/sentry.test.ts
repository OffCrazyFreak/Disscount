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

    const unsent = await sendChanges([
      { title: "New chain without a name and logo: novi", sources: ["novi"] },
    ]);

    expect(unsent).toEqual([]);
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

  it("sends the message without a stack, or Sentry titles it after our function", async () => {
    const { events, dsn } = await receiveEvents();
    startSentry({ SENTRY_DSN: dsn });

    await sendChanges([{ title: "x", sources: [] }]);

    expect(events[0]).not.toHaveProperty("exception");
  });

  it("counts as not sent when Sentry refuses it or is not set up", async () => {
    const { events, dsn } = await receiveEvents(429);
    startSentry({ SENTRY_DSN: dsn });

    const change = { title: "x", sources: [] };

    expect(await sendChanges([change])).toEqual([change]);
    expect(events).toHaveLength(1);

    startSentry({});

    expect(await sendChanges([change])).toEqual([change]);
  });

  it("sends more changes than the SDK holds at once", async () => {
    const { events, dsn } = await receiveEvents();
    startSentry({ SENTRY_DSN: dsn });

    const unsent = await sendChanges(
      Array.from({ length: 120 }, (_, n) => ({ title: `x${n}`, sources: [] })),
    );

    expect(unsent).toEqual([]);
    expect(events).toHaveLength(120);
  });
});
