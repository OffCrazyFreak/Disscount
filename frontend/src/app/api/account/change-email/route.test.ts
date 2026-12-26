import { describe, expect, it, vi } from "vitest";

import { ACCOUNT_ROUTE_HEADERS } from "@/lib/backend-proxy/contract/client-headers";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  changeEmail: vi.fn(),
  limitByIp: vi.fn(async (): Promise<number | null> => null),
}));

vi.mock("@/lib/auth", () => ({
  auth: {
    api: { getSession: mocks.getSession, changeEmail: mocks.changeEmail },
  },
}));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({ limitByIp: mocks.limitByIp }));

const { POST } = await import("@/app/api/account/change-email/route");

describe("POST /api/account/change-email", () => {
  it("refuses a call without the client header before reading the session", async () => {
    const response = await POST(
      new Request("http://localhost/api/account/change-email", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ newEmail: "attacker@example.com" }),
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "csrf_rejected" });
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.changeEmail).not.toHaveBeenCalled();
  });

  it("refuses an address past its limit before any mail is sent", async () => {
    mocks.limitByIp.mockResolvedValueOnce(60);

    const response = await POST(
      new Request("http://localhost/api/account/change-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...ACCOUNT_ROUTE_HEADERS,
        },
        body: JSON.stringify({ newEmail: "new@example.com" }),
      }),
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(mocks.changeEmail).not.toHaveBeenCalled();
  });
});
