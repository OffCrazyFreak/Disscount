import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { IEmailMessage, IEmailResult } from "@/lib/email/provider";
import type { WeeklyEmail } from "@/lib/weekly-email/sending/request-schema";

vi.mock("server-only", () => ({}));

const { state, log, accepts } = vi.hoisted(() => ({
  accepts: vi.fn(),
  state: { accounts: [] as object[] },
  log: { tryReserve: vi.fn(), release: vi.fn(async () => undefined) },
}));
vi.mock("@/lib/weekly-email/switch-by-link", () => ({
  acceptsWeeklyEmail: accepts,
}));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: async () => state.accounts }) }),
    }),
  },
}));
vi.mock("@/lib/email/recipient-send-log", () => ({ recipientSendLog: log }));
const { setTags, captureMessage, captureException } = vi.hoisted(() => ({
  setTags: vi.fn(),
  captureMessage: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock("@/lib/sentry/with-private-request", () => ({
  withPrivateRequest: (report: (scope: object) => void) => {
    const scope = {
      setTags: setTags.mockReturnThis(),
      captureMessage,
      captureException,
    };
    report(scope);
  },
}));
vi.mock("@/lib/weekly-email/sending/find-photos", () => ({
  findPhotos: async () => new Map(),
}));

const { sendWeeklyEmail } =
  await import("@/lib/weekly-email/sending/send-weekly-email");
const { readOffToken } = await import("@/lib/weekly-email/link-token");

const ANA = "3f2b8c1e-0000-4000-8000-000000000001";
const EMAIL: WeeklyEmail = {
  userId: ANA,
  weekStart: "2026-12-21",
  offers: [
    {
      productKey: "3850102101017",
      name: "Maslac",
      sizeAmount: null,
      sizeUnit: null,
      usualCents: 289,
      priceDate: "2026-12-26",
      shops: [{ chain: "konzum", avgCents: 219, lowestCents: 219 }],
    },
  ],
  cards: [],
};

const send = vi.fn<(message: IEmailMessage) => Promise<IEmailResult>>();

beforeEach(() => {
  vi.stubEnv("UNSUBSCRIBE_SECRET", "a-secret-for-tests");
  state.accounts = [
    { email: "ana@example.com", emailVerified: true, locale: "en" },
  ];
  accepts.mockReset().mockResolvedValue(true);
  log.tryReserve.mockReset().mockResolvedValue("reserved");
  log.release.mockClear();
  setTags.mockReset();
  captureMessage.mockReset();
  send.mockReset().mockResolvedValue({ id: "1", error: null });
});

afterEach(() => vi.unstubAllEnvs());

const KEY = `weekly-email/${ANA}/2026-12-21`;

describe("sendWeeklyEmail", () => {
  it("never gives back a slot an earlier try left, which may have gone out", async () => {
    log.tryReserve.mockResolvedValue("held");
    send.mockResolvedValue({
      id: null,
      error: "no",
      errorName: "rate_limit_exceeded",
      errorStatus: 429,
    });

    expect(await sendWeeklyEmail(EMAIL, { send })).toBe("later");
    expect(log.release).not.toHaveBeenCalled();
  });

  it.each(["unsubscribe", "deleted", "new address", "unverified"])(
    "rechecks after rendering: %s",
    async (change) => {
      log.tryReserve.mockImplementationOnce(async () => {
        if (change === "unsubscribe") accepts.mockResolvedValue(false);
        if (change === "deleted") state.accounts = [];
        if (change === "new address")
          state.accounts = [{ email: "new@example.com", emailVerified: true }];
        if (change === "unverified")
          state.accounts = [{ email: "ana@example.com", emailVerified: false }];
        return "reserved";
      });
      expect(await sendWeeklyEmail(EMAIL, { send })).toBe("skipped");
      expect(accepts).toHaveBeenCalledWith(ANA);
      expect(send).not.toHaveBeenCalled();
      expect(log.release).toHaveBeenCalledExactlyOnceWith(
        "ana@example.com",
        KEY,
      );
    },
  );

  it("releases the slot without sending if consent cannot be confirmed", async () => {
    accepts.mockRejectedValueOnce(new Error("offline"));
    expect(await sendWeeklyEmail(EMAIL, { send })).toBe("refused");
    expect(send).not.toHaveBeenCalled();
    expect(log.release).toHaveBeenCalledExactlyOnceWith("ana@example.com", KEY);
  });

  it("sends in the person's language, with the mail app's way to end it", async () => {
    expect(await sendWeeklyEmail(EMAIL, { send })).toBe("sent");

    const [message] = send.mock.calls[0];
    expect(message).toMatchObject({
      to: "ana@example.com",
      replyTo: "info@pingai.eu",
      subject: expect.stringContaining("Maslac: €2.19, usually €2.89"),
      idempotencyKey: `weekly-email/${ANA}/2026-12-21`,
      headers: { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });

    const address = message.headers!["List-Unsubscribe"].slice(1, -1);
    const url = new URL(address);
    expect(url.pathname).toBe("/api/weekly-email/unsubscribe");
    expect(readOffToken(url.searchParams.get("token")!)).toBe(ANA);
  });

  it("keeps a product and its price on one line of the plain text", async () => {
    await sendWeeklyEmail(EMAIL, { send });

    expect(send.mock.calls[0][0].text).toMatch(
      /^\s*Maslac\s+€2\.19 usually €2\.89\s*$/m,
    );
  });

  it.each([
    ["is gone", []],
    ["has no confirmed address", [{ email: "a@b.c", emailVerified: false }]],
  ])("skips an account that %s", async (_, accounts) => {
    state.accounts = accounts;

    expect(await sendWeeklyEmail(EMAIL, { send })).toBe("skipped");
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["day_full", "full"],
    ["recipient_full", "later"],
  ])("sends nothing over the limit: %s", async (slot, outcome) => {
    log.tryReserve.mockResolvedValue(slot);

    expect(await sendWeeklyEmail(EMAIL, { send })).toBe(outcome);
    expect(log.tryReserve).toHaveBeenCalledWith("ana@example.com", 40, KEY);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["daily_quota_exceeded", 429, "full", true],
    ["rate_limit_exceeded", 429, "later", true],
    ["invalid_api_key", 403, "refused", true],
    ["validation_error", 403, "refused", true],
    ["invalid_from_address", 422, "refused", true],
    ["missing_required_field", 422, "refused", true],
    ["validation_error", 422, "skipped", true],
    ["invalid_idempotent_request", 409, "skipped", false],
    ["concurrent_idempotent_requests", 409, null, false],
    ["application_error", null, null, false],
    ["internal_server_error", 500, null, false],
  ])(
    "after %s (%s) answers %s",
    async (errorName, errorStatus, outcome, isGivenBack) => {
      send.mockResolvedValue({ id: null, error: "no", errorName, errorStatus });

      expect(await sendWeeklyEmail(EMAIL, { send })).toBe(outcome);
      expect(log.release).toHaveBeenCalledTimes(isGivenBack ? 1 : 0);
    },
  );

  it("reports what went wrong without the address", async () => {
    send.mockResolvedValue({
      id: null,
      error: "ana@example.com is no address",
      errorName: "validation_error",
      errorStatus: 422,
    });

    await sendWeeklyEmail(EMAIL, { send });

    expect(setTags).toHaveBeenCalledWith({
      flow: "weekly-email",
      emailError: "validation_error",
      emailStatus: 422,
    });
    expect(JSON.stringify(captureMessage.mock.calls)).not.toContain("ana@");
  });

  it("reports nothing when it went out or only has to wait", async () => {
    await sendWeeklyEmail(EMAIL, { send });
    send.mockResolvedValue({
      id: null,
      error: "slow down",
      errorName: "rate_limit_exceeded",
      errorStatus: 429,
    });
    await sendWeeklyEmail(EMAIL, { send });

    expect(captureMessage).not.toHaveBeenCalled();
  });
});
