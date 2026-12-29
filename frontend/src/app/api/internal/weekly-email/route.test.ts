import { readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const withPrivateRequest = vi.fn();
vi.mock("@/lib/sentry/with-private-request", () => ({ withPrivateRequest }));

const sendWeeklyEmail = vi.fn();
vi.mock("@/lib/weekly-email/sending/send-weekly-email", () => ({
  sendWeeklyEmail,
}));

const { POST } = await import("@/app/api/internal/weekly-email/route");

const { request: EMAIL } = JSON.parse(
  readFileSync(
    new URL("../../../../../../contracts/weekly-email.json", import.meta.url),
    "utf8",
  ),
);

function handOver(body: unknown = EMAIL, headers: Record<string, string> = {}) {
  return POST(
    new Request("http://frontend:3000/api/internal/weekly-email", {
      method: "POST",
      body: JSON.stringify(body),
      headers: { authorization: "Bearer shared", ...headers },
    }),
  );
}

beforeEach(() => {
  vi.stubEnv("INTERNAL_API_SECRET", "shared");
  vi.stubEnv("RESEND_NEWS_API_KEY", "re_news");
  vi.stubEnv("NEWS_EMAIL_FROM", "PingAI akcije <akcije@news.pingai.example>");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "a-secret-for-tests");
  sendWeeklyEmail.mockReset().mockResolvedValue("sent");
  withPrivateRequest.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/internal/weekly-email", () => {
  it("sends for the worker and passes the outcome on", async () => {
    const response = await handOver();

    expect(await response.json()).toEqual({ outcome: "sent" });
    expect(sendWeeklyEmail.mock.calls[0][0].userId).toBe(EMAIL.userId);
  });

  it.each([
    ["with another secret", { authorization: "Bearer guess" }],
    ["from the internet", { "cf-connecting-ip": "203.0.113.7" }],
  ])("does not exist for a call %s", async (_, headers) => {
    expect((await handOver(EMAIL, headers)).status).toBe(404);
    expect(sendWeeklyEmail).not.toHaveBeenCalled();
  });

  it("does not exist where no secret is set, whatever is sent", async () => {
    vi.stubEnv("INTERNAL_API_SECRET", "");

    expect((await handOver(EMAIL, { authorization: "Bearer " })).status).toBe(
      404,
    );
  });

  it.each(["RESEND_NEWS_API_KEY", "NEWS_EMAIL_FROM", "UNSUBSCRIBE_SECRET"])(
    "refuses to send without %s",
    async (name) => {
      vi.stubEnv(name, "");

      expect(await (await handOver()).json()).toEqual({ outcome: "refused" });
      expect(sendWeeklyEmail).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["RESEND_NEWS_API_KEY", "re_news and more"],
    ["NEWS_EMAIL_FROM", "PingAI akcije <akcije@news.pingai.example"],
    ["NEWS_EMAIL_FROM", '"PingAI akcije <akcije@news.pingai.example>"'],
  ])("refuses to send with a malformed %s: %s", async (name, value) => {
    vi.stubEnv(name, value);

    expect(await (await handOver()).json()).toEqual({ outcome: "refused" });
    expect(sendWeeklyEmail).not.toHaveBeenCalled();
  });

  it("says it is unclear when the email may have gone out", async () => {
    sendWeeklyEmail.mockResolvedValue(null);

    expect((await handOver()).status).toBe(502);
  });

  it.each([
    ["the news cannot be read", { userId: EMAIL.userId }],
    ["looking the person up fails", EMAIL],
  ])("lets the others go on when %s", async (_, body) => {
    sendWeeklyEmail.mockRejectedValue(new Error("down"));

    expect(await (await handOver(body)).json()).toEqual({ outcome: "failed" });
    expect(withPrivateRequest).toHaveBeenCalledOnce();
  });
});
