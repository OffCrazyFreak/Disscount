import { readFileSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import type { IWeeklyEmail } from "./claim-next.js";
import { handOverWith } from "./hand-over.js";

// The web app checks the same example (weekly-email/request-schema.test.ts), so both follow a change together.
const { request: EMAIL, outcomes } = JSON.parse(
  readFileSync(
    new URL("../../../contracts/weekly-email.json", import.meta.url),
    "utf8",
  ),
) as { request: IWeeklyEmail; outcomes: string[] };

let server: Server | undefined;

afterEach(() => server?.close());

async function serve(listener: RequestListener) {
  server = createServer(listener);
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
}

describe("handOverWith", () => {
  it.each(outcomes)("passes the web app's answer %s on", async (outcome) => {
    let given: unknown;
    const address = await serve(async (request, response) => {
      expect(request.headers.authorization).toBe("Bearer secret");
      given = JSON.parse((await request.toArray()).join(""));
      response.end(JSON.stringify({ outcome }));
    });

    expect(await handOverWith("secret", address)(EMAIL)).toBe(outcome);
    expect(given).toEqual(EMAIL);
  });

  it.each([
    [401, "refused"],
    [404, "refused"],
    [500, "unclear"],
    [502, "unclear"],
  ])("takes %d as %s", async (status, outcome) => {
    const address = await serve((_, response) => {
      response.writeHead(status).end();
    });

    expect(await handOverWith("secret", address)(EMAIL)).toBe(outcome);
  });

  it("knows that nothing was sent when nobody answered the door", async () => {
    const address = await serve(() => undefined);
    await new Promise((resolve) => server!.close(resolve));

    expect(await handOverWith("secret", address)(EMAIL)).toBe("unreachable");
  });

  it("does not know when the line broke after the request", async () => {
    const address = await serve((request) => void request.socket.destroy());

    expect(await handOverWith("secret", address)(EMAIL)).toBe("unclear");
  });
});
