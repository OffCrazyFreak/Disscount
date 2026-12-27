import { EventEmitter } from "node:events";

import type pg from "pg";
import { describe, expect, it, vi } from "vitest";

import { withClient } from "./with-client.js";

function fakePool() {
  const client = Object.assign(new EventEmitter(), { release: vi.fn() });

  return {
    client,
    pool: { connect: async () => client } as unknown as pg.Pool,
  };
}

describe("withClient", () => {
  it("survives a connection that drops between statements and throws that connection away", async () => {
    const { client, pool } = fakePool();
    const dropped = new Error("terminated by administrator");

    await withClient(pool, async () => client.emit("error", dropped));

    expect(client.release).toHaveBeenCalledWith(dropped);
    expect(client.listenerCount("error")).toBe(0);
  });

  it("gives a healthy connection back when the work fails", async () => {
    const { client, pool } = fakePool();

    await expect(
      withClient(pool, () => Promise.reject(new Error("broken"))),
    ).rejects.toThrow("broken");
    expect(client.release).toHaveBeenCalledWith(undefined);
  });
});
