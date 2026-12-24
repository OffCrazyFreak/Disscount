import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const switchWeeklyEmail = vi.fn(async () => true);
vi.mock("@/lib/weekly-email/switch-by-link", () => ({ switchWeeklyEmail }));

const { GET, POST } = await import("@/app/api/weekly-email/unsubscribe/route");
const { readUndoToken, signOffToken } =
  await import("@/lib/weekly-email/link-token");

const ANA = "3f2b8c1e-0000-4000-8000-000000000001";

function addressed(token: string, init?: RequestInit) {
  const query = new URLSearchParams({ token, lang: "en" });

  return new Request(
    `https://pingai.example/api/weekly-email/unsubscribe?${query}`,
    {
      ...init,
    },
  );
}

/** What Gmail sends: a form body, no cookie, no header of ours. */
function oneClick(token: string) {
  return POST(
    addressed(token, {
      method: "POST",
      body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }),
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", "a-secret-for-tests");
  switchWeeklyEmail.mockReset().mockResolvedValue(true);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/weekly-email/unsubscribe", () => {
  it("turns the email off at once for the mail app's own button", async () => {
    const response = await oneClick(signOffToken(ANA));

    expect(response.status).toBe(200);
    expect(switchWeeklyEmail).toHaveBeenCalledWith(ANA, {
      isOn: false,
      reason: "EMAIL_LINK",
      locale: "en",
    });
    const { undoToken } = await response.json();
    expect(readUndoToken(undoToken)).toBe(ANA);
  });

  it("offers nothing to take back when it was off already", async () => {
    switchWeeklyEmail.mockResolvedValue(false);
    const response = await oneClick(signOffToken(ANA));

    expect(await response.json()).toEqual({ undoToken: null });
  });

  it("refuses a forged link", async () => {
    expect((await oneClick("v1.forged")).status).toBe(400);
    expect(switchWeeklyEmail).not.toHaveBeenCalled();
  });

  it.each([
    [
      "the backend fails",
      () => void switchWeeklyEmail.mockRejectedValue(new Error("down")),
    ],
    [
      "this site has no secret",
      () => void vi.stubEnv("UNSUBSCRIBE_SECRET", ""),
    ],
  ])("asks to try later when %s", async (_, arrange) => {
    const token = signOffToken(ANA);
    arrange();

    expect((await oneClick(token)).status).toBe(503);
  });
});

describe("GET /api/weekly-email/unsubscribe", () => {
  it("only leads to the page, in the email's language", () => {
    const response = GET(addressed("v1.a.b"));

    expect(response.status).toBe(303);
    expect(new URL(response.headers.get("Location")!)).toMatchObject({
      pathname: "/en/unsubscribe",
      search: "?token=v1.a.b",
    });
    expect(switchWeeklyEmail).not.toHaveBeenCalled();
  });
});
