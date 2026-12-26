import { beforeEach, describe, expect, it, vi } from "vitest";

const proxyToBackend = vi.hoisted(() => vi.fn());
vi.mock("@/lib/backend-proxy/proxy-to-backend", () => ({ proxyToBackend }));

const { DELETE, GET, PATCH } = await import("@/app/api/[...path]/route");

const USER_ID = "7b1f3c1e-6f0a-4b52-9a53-0d6f7b9f0a11";

function call(handler: typeof GET, path: string[]) {
  return handler(new Request("http://localhost:3000/api/x"), {
    params: Promise.resolve({ path }),
  });
}

describe("the general backend route", () => {
  beforeEach(() => {
    proxyToBackend.mockReset().mockResolvedValue(new Response(null));
  });

  it("refuses one admin user, which an encoded path would bring here without a proof", async () => {
    for (const handler of [DELETE, PATCH]) {
      const response = await call(handler, ["admin", "users", USER_ID]);

      expect(response.status).toBe(404);
    }
    expect(proxyToBackend).not.toHaveBeenCalled();
  });

  it("still forwards the admin user list", async () => {
    await call(GET, ["admin", "users"]);

    expect(proxyToBackend).toHaveBeenCalledOnce();
  });
});
