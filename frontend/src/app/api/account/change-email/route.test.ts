import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  changeEmail: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: {
    api: { getSession: mocks.getSession, changeEmail: mocks.changeEmail },
  },
}));
vi.mock("@/db", () => ({ db: {} }));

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
});
