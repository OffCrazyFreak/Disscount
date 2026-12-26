import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));

vi.mock("@sentry/nextjs", () => sentry);

import hr from "@/i18n/messages/hr";
import {
  DAILY_LINK_EMAIL_CAP,
  DAILY_SIGNED_IN_EMAIL_CAP,
  DailyLinkCapReachedError,
} from "@/lib/email/daily-link-cap";
import { EmailService } from "@/lib/email/email-service";
import type { ReserveOutcome } from "@/lib/email/recipient-send-cap";
import type { IEmailMessage, IEmailProvider } from "@/lib/email/provider";

const TOKEN = "raw-reset-token-abc123";
const TOKEN_HASH = createHash("sha256").update(TOKEN).digest("hex");

const args = {
  to: "person@example.com",
  locale: "hr" as const,
  url: `https://pingai.eu/api/auth/reset-password/${TOKEN}`,
  token: TOKEN,
  newEmail: "new@example.com",
  isEmailChange: false,
};

function recordingService(outcome: ReserveOutcome = "reserved") {
  const sent: IEmailMessage[] = [];

  const provider: IEmailProvider = {
    send: vi.fn(async (message: IEmailMessage) => {
      sent.push(message);

      return { id: "email-id", error: null };
    }),
  };

  const gate = {
    tryReserve: vi.fn().mockResolvedValue(outcome),
    release: vi.fn().mockResolvedValue(undefined),
  };

  return { sent, gate, service: new EmailService(provider, gate) };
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

describe("EmailService verification email", () => {
  it.each([
    ["a new sign-up", false, hr.emails.verification],
    ["the new address of an account", true, hr.emails.newAddress],
  ])("words the mail for %s", async (_, isEmailChange, copy) => {
    const { sent, gate, service } = recordingService();

    await service.sendVerificationEmail({ ...args, isEmailChange });

    expect(sent[0]?.subject).toBe(copy.subject);
    expect(JSON.stringify(sent[0]?.react)).toContain(
      JSON.stringify(copy.footnote),
    );
    expect(gate.tryReserve).toHaveBeenCalledWith(args.to, DAILY_LINK_EMAIL_CAP);
  });
});

describe("EmailService daily link cap", () => {
  it("refuses a link anyone can request once the day's cap is spent", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { sent, service } = recordingService("day_full");

    await expect(service.sendVerificationEmail(args)).rejects.toBeInstanceOf(
      DailyLinkCapReachedError,
    );
    await expect(service.sendPasswordReset(args)).rejects.toBeInstanceOf(
      DailyLinkCapReachedError,
    );

    expect(sent).toHaveLength(0);
  });

  it("tells Sentry once a day however many links it refuses", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers({ now: new Date("2026-11-30T10:00:00Z") });
    const { service } = recordingService("day_full");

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

  it("reserves a link under the day's cap, decided with the insert", async () => {
    const { sent, gate, service } = recordingService();

    await service.sendVerificationEmail(args);

    expect(gate.tryReserve).toHaveBeenCalledWith(args.to, DAILY_LINK_EMAIL_CAP);
    expect(sent).toHaveLength(1);
  });

  it("keeps the last sends of the day from mail a signed-in account can ask for", async () => {
    const { gate, service } = recordingService();

    await service.sendChangeEmailConfirmation({
      ...args,
      newEmail: "new@example.com",
    });
    await service.sendReauthCode({
      to: args.to,
      locale: args.locale,
      code: "123456",
      codeId: "code-1",
    });

    expect(gate.tryReserve).toHaveBeenNthCalledWith(
      1,
      args.to,
      DAILY_SIGNED_IN_EMAIL_CAP,
    );
    expect(gate.tryReserve).toHaveBeenNthCalledWith(
      2,
      args.to,
      DAILY_SIGNED_IN_EMAIL_CAP,
    );
  });

  it("reserves security notices without the day's cap", async () => {
    const { sent, gate, service } = recordingService();

    await service.sendPasswordChanged({ ...args, eventId: "event-1" });

    expect(gate.tryReserve).toHaveBeenCalledWith(args.to, undefined);
    expect(sent).toHaveLength(1);
  });
});
