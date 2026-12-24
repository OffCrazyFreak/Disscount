import { createHash } from "node:crypto";

import * as Sentry from "@sentry/nextjs";

import { IEmailMessage, IEmailProvider } from "@/lib/email/provider";
import {
  buildActionEmail,
  buildCodeEmail,
  type EmailKind,
} from "@/lib/email/email-copy";
import {
  IRecipientSendGate,
  RecipientCapReachedError,
} from "@/lib/email/recipient-send-cap";
import {
  DAILY_CAPPED_KINDS,
  DAILY_LINK_EMAIL_CAP,
  DAILY_SIGNED_IN_EMAIL_CAP,
  DailyLinkCapReachedError,
} from "@/lib/email/daily-link-cap";
import type { AppLocale } from "@/i18n/locales";
import ActionEmail from "@/emails/components/action-email";
import CodeEmail from "@/emails/components/code-email";

interface IActionEmailArgs {
  to: string;
  locale: AppLocale;
  url: string;
  newEmail?: string;
}

interface ITokenEmailArgs extends IActionEmailArgs {
  // Hashed into the idempotency key, so a retried hook does not send a duplicate.
  token: string;
}

interface IVerificationEmailArgs extends ITokenEmailArgs {
  // better-auth asks for one mail to confirm both a new sign-up and the new address of an existing account.
  isEmailChange: boolean;
}

interface ICodeEmailArgs {
  to: string;
  locale: AppLocale;
  code: string;
  // One id per code, so a retried send cannot mail the same code twice.
  codeId: string;
}

interface INoticeEmailArgs extends IActionEmailArgs {
  // One id per security event, so a retried hook cannot mail the same notice twice.
  eventId: string;
}

interface IEmailChangedArgs extends INoticeEmailArgs {
  newEmail: string;
}

interface IChangeEmailArgs extends ITokenEmailArgs {
  newEmail: string;
}

function dailyCapFor(kind: EmailKind): number | undefined {
  if (DAILY_CAPPED_KINDS.has(kind)) return DAILY_LINK_EMAIL_CAP;
  if (kind === "changeEmail") return DAILY_SIGNED_IN_EMAIL_CAP;

  return undefined;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Resend keeps request logs, so the key carries a hash: stable per token, useless as a link.
function tokenIdempotencyKey(purpose: string, token: string) {
  const tokenHash = createHash("sha256").update(token).digest("hex");

  return `${purpose}/${tokenHash}`;
}

// Call sites depend on this, not on Resend, so a provider swap touches only ./index.
export class EmailService {
  private capReportedDay: number | null = null;

  constructor(
    private readonly provider: IEmailProvider,
    private readonly recipientGate: IRecipientSendGate,
  ) {}

  private refuseOverDailyCap(): never {
    console.warn("Daily email cap reached; refused a link or a code");
    this.reportCapOncePerDay();
    throw new DailyLinkCapReachedError();
  }

  // People stop getting sign-up and reset mail, so the owner must hear of it, but a flood should raise one event.
  private reportCapOncePerDay() {
    const today = Math.floor(Date.now() / DAY_MS);
    if (this.capReportedDay === today) return;

    this.capReportedDay = today;
    Sentry.captureMessage("Daily link email cap reached", "warning");
  }

  // The provider returns { error }, so surface it; a spent cap throws too, keeping callers enumeration-safe.
  private async send(message: IEmailMessage, dailyCap?: number): Promise<void> {
    const outcome = await this.recipientGate.tryReserve(message.to, dailyCap);
    if (outcome === "day_full") this.refuseOverDailyCap();
    if (outcome === "recipient_full") throw new RecipientCapReachedError();

    const { error } = await this.provider.send(message);
    if (error) {
      // The provider's error is the one worth logging, not a failed give-back.
      await this.recipientGate
        .release(message.to)
        .catch((releaseError: unknown) =>
          console.warn(
            "Failed to release a recipient email slot:",
            releaseError instanceof Error
              ? releaseError.name
              : typeof releaseError,
          ),
        );
      throw new Error(error);
    }
  }

  private async sendAction(
    kind: EmailKind,
    idempotencyKey: string,
    { to, locale, url, newEmail }: IActionEmailArgs,
  ) {
    const { subject, props } = await buildActionEmail(locale, kind, url, {
      newEmail,
    });

    return this.send(
      { to, subject, react: ActionEmail(props), idempotencyKey },
      dailyCapFor(kind),
    );
  }

  async sendVerificationEmail(args: IVerificationEmailArgs) {
    return this.sendAction(
      args.isEmailChange ? "newAddress" : "verification",
      tokenIdempotencyKey("verify-email", args.token),
      args,
    );
  }

  async sendPasswordReset(args: ITokenEmailArgs) {
    return this.sendAction(
      "passwordReset",
      tokenIdempotencyKey("reset-password", args.token),
      args,
    );
  }

  // Same underlying reset token, different wording: for OAuth-only accounts adding a password.
  async sendSetPassword(args: ITokenEmailArgs) {
    return this.sendAction(
      "setPassword",
      tokenIdempotencyKey("set-password", args.token),
      args,
    );
  }

  async sendBreachedPassword(args: ITokenEmailArgs) {
    return this.sendAction(
      "breachedPassword",
      tokenIdempotencyKey("breached-password", args.token),
      args,
    );
  }

  async sendAccountExists(args: ITokenEmailArgs) {
    return this.sendAction(
      "accountExists",
      tokenIdempotencyKey("account-exists", args.token),
      args,
    );
  }

  async sendCompleteSignUp(args: ITokenEmailArgs) {
    return this.sendAction(
      "completeSignUp",
      tokenIdempotencyKey("complete-sign-up", args.token),
      args,
    );
  }

  // Goes to the CURRENT address, so a hijacked session can't move the account.
  async sendChangeEmailConfirmation(args: IChangeEmailArgs) {
    return this.sendAction(
      "changeEmail",
      tokenIdempotencyKey("change-email", args.token),
      args,
    );
  }

  async sendReauthCode({ to, locale, code, codeId }: ICodeEmailArgs) {
    const { subject, props } = await buildCodeEmail(locale, code);

    return this.send(
      {
        to,
        subject,
        react: CodeEmail(props),
        idempotencyKey: `reauth-code/${codeId}`,
      },
      DAILY_SIGNED_IN_EMAIL_CAP,
    );
  }

  // Security notice after a password change or reset, so a takeover does not go unseen.
  async sendPasswordChanged(args: INoticeEmailArgs) {
    return this.sendAction(
      "passwordChanged",
      `password-changed/${args.eventId}`,
      args,
    );
  }

  // To the old address, the only inbox an owner locked out by a hijacked email change still reads.
  async sendEmailChanged(args: IEmailChangedArgs) {
    return this.sendAction(
      "emailChanged",
      `email-changed/${args.eventId}`,
      args,
    );
  }
}
