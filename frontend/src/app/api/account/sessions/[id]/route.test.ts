import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  revokeAccountSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@/lib/auth/account/account-sessions", () => ({
  revokeAccountSession: mocks.revokeAccountSession,
}));
vi.mock("@/lib/security-events/record-security-event", () => ({
  recordSecurityEvent: vi.fn(),
}));

const { DELETE } = await import("@/app/api/account/sessions/[id]/route");

const SESSION_ID = "6f1c2a8e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

describe("DELETE /api/account/sessions/[id]", () => {
  it("refuses a call without the client header before ending anything", async () => {
    const response = await DELETE(
      new Request(`http://localhost/api/account/sessions/${SESSION_ID}`, {
        method: "DELETE",
        headers: { Origin: "https://evil.example" },
      }),
      { params: Promise.resolve({ id: SESSION_ID }) },
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "csrf_rejected" });
    expect(mocks.getSession).not.toHaveBeenCalled();
    expect(mocks.revokeAccountSession).not.toHaveBeenCalled();
  });
});
