import { onlineManager, QueryClient } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { orNearby } from "@/lib/cijene-api/nearby/or-nearby";

const client = new QueryClient();
const context = { client, queryKey: ["price"] };

async function files() {
  return "from the phone";
}

async function noFiles() {
  return null;
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
  client.clear();
});

it("asks nobody while offline when the phone has the answer", async () => {
  onlineManager.setOnline(false);
  const ask = vi.fn(async () => "online");

  expect(await orNearby(context, ask, files)).toBe("from the phone");
  expect(ask).not.toHaveBeenCalled();
});

it("prefers the online answer while it comes in time", async () => {
  expect(await orNearby(context, async () => "online", files)).toBe("online");
});

it("answers from the phone when nothing gets through, and passes on a refusal", async () => {
  const unreachable = new AxiosError("Network Error");
  const refused = new AxiosError("Not found", "404", undefined, undefined, {
    status: 404,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: null,
  });

  expect(
    await orNearby(context, () => Promise.reject(unreachable), files),
  ).toBe("from the phone");
  await expect(
    orNearby(context, () => Promise.reject(refused), files),
  ).rejects.toBe(refused);
  await expect(
    orNearby(context, () => Promise.reject(unreachable), noFiles),
  ).rejects.toBe(unreachable);
});

it("shows the phone's answer after 4 slow seconds until the online one comes", async () => {
  const online = Promise.withResolvers<string>();
  const answer = orNearby(context, () => online.promise, files);

  await vi.advanceTimersByTimeAsync(4_001);
  expect(await answer).toBe("from the phone");

  online.resolve("online");
  await vi.advanceTimersByTimeAsync(0);
  expect(client.getQueryData(["price"])).toBe("online");
});

it("prefers an online answer that came while the files were read", async () => {
  const online = Promise.withResolvers<string>();
  const answer = orNearby(
    context,
    () => online.promise,
    async () => {
      online.resolve("online");
      return "from the phone";
    },
  );

  await vi.advanceTimersByTimeAsync(4_001);
  expect(await answer).toBe("online");
});
