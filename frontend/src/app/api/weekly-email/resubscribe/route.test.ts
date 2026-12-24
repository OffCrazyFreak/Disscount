import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const switchWeeklyEmail = vi.fn(async () => true);
vi.mock("@/lib/weekly-email/switch-by-link", () => ({ switchWeeklyEmail }));

const { POST } = await import("@/app/api/weekly-email/resubscribe/route");
const { signOffToken, signUndoToken } =
  await import("@/lib/weekly-email/link-token");
const { ACCOUNT_ROUTE_HEADERS } =
  await import("@/lib/backend-proxy/contract/client-headers");

const ANA = "3f2b8c1e-0000-4000-8000-000000000001";

function takeBack(token: string, headers = ACCOUNT_ROUTE_HEADERS) {
  return POST(
    new Request("https://pingai.example/api/weekly-email/resubscribe", {
      method: "POST",
      headers,
      body: JSON.stringify({ token, locale: "de" }),
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", "a-secret-for-tests");
  switchWeeklyEmail.mockReset().mockResolvedValue(true);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/weekly-email/resubscribe", () => {
  it("turns the email on again right after it was turned off", async () => {
    expect((await takeBack(signUndoToken(ANA))).status).toBe(200);
    expect(switchWeeklyEmail).toHaveBeenCalledWith(ANA, {
      isOn: true,
      reason: "EMAIL_LINK",
      locale: "de",
    });
  });

  it("never does so for the link from an email", async () => {
    expect((await takeBack(signOffToken(ANA))).status).toBe(400);
    expect(switchWeeklyEmail).not.toHaveBeenCalled();
  });

  it("refuses another site's page", async () => {
    expect((await takeBack(signUndoToken(ANA), {})).status).toBe(403);
  });

  it("asks to try later when the backend fails", async () => {
    switchWeeklyEmail.mockRejectedValue(new Error("down"));

    expect((await takeBack(signUndoToken(ANA))).status).toBe(503);
  });
});
