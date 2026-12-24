import { beforeEach, describe, expect, it, vi } from "vitest";

import { USER_HEADER } from "@/lib/backend-proxy/contract/proxy-contract";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  proxyToBackend: vi.fn(),
  deleteErasedIdentity: vi.fn(),
  captureException: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: mocks.getSession } },
}));
vi.mock("@/lib/backend-proxy/proxy-to-backend", () => ({
  proxyToBackend: mocks.proxyToBackend,
}));
vi.mock("@/lib/auth/erasure/delete-erased-identity", () => ({
  deleteErasedIdentity: mocks.deleteErasedIdentity,
}));
vi.mock("@sentry/nextjs", () => ({ captureException: mocks.captureException }));

const { DELETE, PATCH } = await import("@/app/api/admin/users/[userId]/route");

const TARGET_ID = "7f1c2d3e-4b5a-4c6d-8e9f-0a1b2c3d4e5f";
const ADMIN_ID = "11111111-2222-4333-8444-555555555555";
const URL = `http://localhost/api/admin/users/${TARGET_ID}`;

function context(userId = TARGET_ID) {
  return { params: Promise.resolve({ userId }) };
}

function signedInMinutesAgo(minutes: number) {
  mocks.getSession.mockResolvedValue({
    user: { id: ADMIN_ID },
    session: { createdAt: new Date(Date.now() - minutes * 60_000) },
  });
}

function springAnswers(status: number, body: unknown) {
  mocks.proxyToBackend.mockResolvedValue(Response.json(body, { status }));
}

describe("DELETE /api/admin/users/[userId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.deleteErasedIdentity.mockResolvedValue(undefined);
    signedInMinutesAgo(1);
  });

  it("deletes the login after Spring erased the app data", async () => {
    springAnswers(200, { message: "User deleted successfully" });

    const response = await DELETE(
      new Request(URL, { method: "DELETE" }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(mocks.proxyToBackend).toHaveBeenCalledWith(expect.any(Request), [
      "admin",
      "users",
      TARGET_ID,
    ]);
    expect(mocks.deleteErasedIdentity).toHaveBeenCalledExactlyOnceWith(
      TARGET_ID,
    );
  });

  it.each([
    [403, { code: "forbidden" }],
    [400, { code: "error.user.cannotDeleteSelf" }],
    [409, { code: "error.user.lastAdminDelete" }],
    [504, { code: "backend_timeout" }],
  ])("keeps the login when Spring answers %i", async (status, body) => {
    springAnswers(status, body);

    const response = await DELETE(
      new Request(URL, { method: "DELETE" }),
      context(),
    );

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual(body);
    expect(mocks.deleteErasedIdentity).not.toHaveBeenCalled();
  });

  it("reports a failed login delete after the erase, so the admin sees an error and can retry", async () => {
    springAnswers(200, { message: "User deleted successfully" });
    mocks.deleteErasedIdentity.mockRejectedValue(new Error("connection reset"));

    const response = await DELETE(
      new Request(URL, { method: "DELETE" }),
      context(),
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "auth_unavailable" });
    expect(mocks.captureException).toHaveBeenCalledWith(expect.any(Error), {
      tags: { flow: "admin-user-delete" },
      extra: { targetUserId: TARGET_ID },
    });
  });

  it("refuses an id that is not a uuid before anything runs", async () => {
    const response = await DELETE(
      new Request("http://localhost/api/admin/users/x", { method: "DELETE" }),
      context("x"),
    );

    expect(response.status).toBe(400);
    expect(mocks.proxyToBackend).not.toHaveBeenCalled();
    expect(mocks.deleteErasedIdentity).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/admin/users/[userId]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signedInMinutesAgo(1);
  });

  it("still reaches Spring, as this file shadows the catch-all for the whole path", async () => {
    springAnswers(200, { id: TARGET_ID });

    const response = await PATCH(
      new Request(URL, { method: "PATCH" }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(mocks.proxyToBackend).toHaveBeenCalledWith(expect.any(Request), [
      "admin",
      "users",
      TARGET_ID,
    ]);
    expect(mocks.deleteErasedIdentity).not.toHaveBeenCalled();
  });
});

describe("a session proven more than 15 minutes ago", () => {
  it.each([
    ["DELETE", DELETE],
    ["PATCH", PATCH],
  ])("is asked for a new proof before %s runs", async (method, handler) => {
    vi.clearAllMocks();
    signedInMinutesAgo(16);

    const request = new Request(URL, {
      method,
      headers: { [USER_HEADER]: ADMIN_ID },
    });
    const response = await handler(request, context());

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "reauth_required" });
    expect(mocks.proxyToBackend).not.toHaveBeenCalled();
    expect(mocks.deleteErasedIdentity).not.toHaveBeenCalled();
  });

  it("leaves a tab of another account to the proxy, which says the account changed", async () => {
    vi.clearAllMocks();
    signedInMinutesAgo(16);
    springAnswers(401, { code: "session_changed" });

    const request = new Request(URL, {
      method: "PATCH",
      headers: { [USER_HEADER]: TARGET_ID },
    });
    const response = await PATCH(request, context());

    expect(await response.json()).toMatchObject({ code: "session_changed" });
  });

  it("reports a session that could not be read, which the browser leaves to the server", async () => {
    vi.clearAllMocks();
    mocks.getSession.mockRejectedValue(new Error("database down"));

    const response = await PATCH(
      new Request(URL, { method: "PATCH" }),
      context(),
    );

    expect(await response.json()).toMatchObject({ code: "auth_unavailable" });
    expect(mocks.captureException).toHaveBeenCalledOnce();
    expect(mocks.proxyToBackend).not.toHaveBeenCalled();
  });
});
