import { describe, expect, it, vi } from "vitest";

import { openFromPush } from "@/lib/push/opening/open-from-push";
import { PUSH_OPENED_MESSAGE } from "@/lib/push/worker-messages";

const ADDRESS = "https://pingai.eu/?bell=push";

function clientsWith(pages: object[]) {
  const openWindow = vi.fn(async () => null);
  const clients = {
    matchAll: async () => pages,
    openWindow,
  } as unknown as Clients;

  return { clients, openWindow };
}

describe("openFromPush", () => {
  it("opens the app when no page is open", async () => {
    const { clients, openWindow } = clientsWith([]);

    await openFromPush(clients, ADDRESS);

    expect(openWindow).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });

  it("brings an open page forward and tells it, without loading again", async () => {
    const page = { focus: vi.fn(async () => page), postMessage: vi.fn() };
    const { clients, openWindow } = clientsWith([page]);

    await openFromPush(clients, ADDRESS);

    expect(page.focus).toHaveBeenCalledOnce();
    expect(page.postMessage).toHaveBeenCalledWith(PUSH_OPENED_MESSAGE);
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("opens a new page when the browser refuses to bring one forward", async () => {
    const page = {
      focus: vi.fn(async () => Promise.reject(new Error("not allowed"))),
      postMessage: vi.fn(),
    };
    const { clients, openWindow } = clientsWith([page]);

    await openFromPush(clients, ADDRESS);

    expect(openWindow).toHaveBeenCalledExactlyOnceWith(ADDRESS);
  });
});
