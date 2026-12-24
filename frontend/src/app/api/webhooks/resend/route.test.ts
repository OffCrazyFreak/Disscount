import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const stopMailTo = vi.fn(async () => undefined);
vi.mock("@/lib/weekly-email/stop-mail-to", () => ({ stopMailTo }));

const { POST } = await import("@/app/api/webhooks/resend/route");

const KEY = Buffer.from("a key for tests only, not a real one");
const SECRET = `whsec_${KEY.toString("base64")}`;

function event(type: string) {
  return JSON.stringify({
    type,
    created_at: "2026-12-24T10:00:00Z",
    data: { id: "1", email: "ana@example.com", origin: "bounce" },
  });
}

/** Signed as Resend signs, by the Standard Webhooks rules. */
function deliver(body: string, { key = KEY, ageSeconds = 0 } = {}) {
  const id = "msg_1";
  const timestamp = String(Math.floor(Date.now() / 1000) - ageSeconds);
  const signature = createHmac("sha256", key)
    .update(`${id}.${timestamp}.${body}`)
    .digest("base64");

  return POST(
    new Request("https://pingai.example/api/webhooks/resend", {
      method: "POST",
      body,
      headers: {
        "svix-id": id,
        "svix-timestamp": timestamp,
        "svix-signature": `v1,${signature}`,
      },
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("RESEND_WEBHOOK_SECRET", SECRET);
  vi.stubEnv("RESEND_API_KEY", "re_test");
  stopMailTo.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/webhooks/resend", () => {
  it("stops mail to an address Resend gave up on", async () => {
    const response = await deliver(event("suppression.added"));

    expect(response.status).toBe(204);
    expect(stopMailTo).toHaveBeenCalledWith("ana@example.com", "bounce");
  });

  it("takes any other report without doing anything", async () => {
    expect((await deliver(event("email.delivered"))).status).toBe(204);
    expect(stopMailTo).not.toHaveBeenCalled();
  });

  it.each([
    ["signed with another key", { key: Buffer.from("another key") }],
    ["an hour old", { ageSeconds: 3_600 }],
  ])("refuses a report %s", async (_, forged) => {
    const response = await deliver(event("suppression.added"), forged);

    expect(response.status).toBe(401);
    expect(stopMailTo).not.toHaveBeenCalled();
  });

  it("asks for the report again when it could not be saved", async () => {
    stopMailTo.mockRejectedValue(new Error("down"));

    expect((await deliver(event("suppression.added"))).status).toBe(500);
  });

  it("does not exist where no secret is set", async () => {
    vi.stubEnv("RESEND_WEBHOOK_SECRET", "");

    expect((await deliver(event("suppression.added"))).status).toBe(404);
  });
});
