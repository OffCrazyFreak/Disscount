import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));

vi.mock("@sentry/nextjs", () => sentry);

import {
  DAILY_LINK_EMAIL_CAP,
  DailyLinkCapReachedError,
} from "@/lib/email/daily-link-cap";
import { EmailService } from "@/lib/email/email-service";
import type { IEmailMessage, IEmailProvider } from "@/lib/email/provider";

const TOKEN = "raw-reset-token-abc123";
const TOKEN_HASH = createHash("sha256").update(TOKEN).digest("hex");

const args = {
  to: "person@example.com",
  locale: "hr" as const,
  url: `https://disscount.me/api/auth/reset-password/${TOKEN}`,
  token: TOKEN,
  newEmail: "new@example.com",
};

function recordingService(sentToday = 0) {
  const sent: IEmailMessage[] = [];

  const provider: IEmailProvider = {
    send: vi.fn(async (message: IEmailMessage) => {
      sent.push(message);

      return { id: "email-id", error: null };
    }),
  };

  const gate = {
    tryReserve: vi.fn().mockResolvedValue(true),
    release: vi.fn().mockResolvedValue(undefined),
  };

  const dailySends = { sentInLastDay: vi.fn().mockResolvedValue(sentToday) };

  return { sent, gate, service: new EmailService(provider, gate, dailySends) };
}

const tokenSends = [
  [
    "verify-email",
    (service: EmailService) => service.sendVerificationEmail(args),
  ],
  [
    "reset-password",
    (service: EmailService) => service.sendPasswordReset(args),
  ],
  ["set-password", (service: EmailService) => service.sendSetPassword(args)],
  [
    "breached-password",
    (service: EmailService) => service.sendBreachedPassword(args),
  ],
  [
    "account-exists",
    (service: EmailService) => service.sendAccountExists(args),
  ],
  [
    "complete-sign-up",
    (service: EmailService) => service.sendCompleteSignUp(args),
  ],
  [
    "change-email",
    (service: EmailService) => service.sendChangeEmailConfirmation(args),
  ],
] as const;

describe("EmailService token idempotency keys", () => {
  it.each(tokenSends)(
    "keys the %s email by a hash of the token, never the token itself",
    async (purpose, send) => {
      const { sent, service } = recordingService();

      await send(service);

      const key = sent[0]?.idempotencyKey;

      expect(key).toBe(`${purpose}/${TOKEN_HASH}`);
      expect(key).not.toContain(TOKEN);
    },
  );

  it("gives a retried send for the same token the same key", async () => {
    const { sent, service } = recordingService();

    await service.sendPasswordReset(args);
    await service.sendPasswordReset(args);

    expect(sent[1]?.idempotencyKey).toBe(sent[0]?.idempotencyKey);
  });

  it("gives a different token a different key", async () => {
    const { sent, service } = recordingService();

    await service.sendPasswordReset(args);
    await service.sendPasswordReset({ ...args, token: "another-token" });

    expect(sent[1]?.idempotencyKey).not.toBe(sent[0]?.idempotencyKey);
  });
});

describe("EmailService daily link cap", () => {
  it("refuses a link anyone can request once the day's cap is spent", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { sent, gate, service } = recordingService(DAILY_LINK_EMAIL_CAP);

    await expect(service.sendVerificationEmail(args)).rejects.toBeInstanceOf(
      DailyLinkCapReachedError,
    );
    await expect(service.sendPasswordReset(args)).rejects.toBeInstanceOf(
      DailyLinkCapReachedError,
    );

    expect(sent).toHaveLength(0);
    expect(gate.tryReserve).not.toHaveBeenCalled();
  });

  it("tells Sentry once a day however many links it refuses", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ now: new Date("2026-11-30T10:00:00Z") });
    const { service } = recordingService(DAILY_LINK_EMAIL_CAP);

    await service.sendVerificationEmail(args).catch(() => {});
    await service.sendPasswordReset(args).catch(() => {});
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      "Daily link email cap reached",
      "warning",
    );

    vi.setSystemTime(new Date("2026-12-01T10:00:00Z"));
    await service.sendVerificationEmail(args).catch(() => {});
    vi.useRealTimers();

    expect(sentry.captureMessage).toHaveBeenCalledTimes(2);
  });

  it("still sends security notices past the cap", async () => {
    const { sent, service } = recordingService(DAILY_LINK_EMAIL_CAP);

    await service.sendPasswordChanged({ ...args, eventId: "event-1" });

    expect(sent).toHaveLength(1);
  });

  it("sends a link while the day's cap has room", async () => {
    const { sent, service } = recordingService(DAILY_LINK_EMAIL_CAP - 1);

    await service.sendVerificationEmail(args);

    expect(sent).toHaveLength(1);
  });
});
