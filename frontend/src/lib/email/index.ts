// Makes importing this (and RESEND_API_KEY) from a client bundle a build error.
import "server-only";

import { serverEnv } from "@/lib/server-env";
import { EmailService } from "@/lib/email/email-service";
import { ResendProvider } from "@/lib/email/resend-provider";
import { recipientSendLog } from "@/lib/email/recipient-send-log";
import { TerminalFallbackProvider } from "@/lib/email/terminal-fallback-provider";

// The only place Resend is wired in; swapping providers is this line alone.
const resend = new ResendProvider(
  serverEnv.RESEND_API_KEY,
  serverEnv.EMAIL_FROM,
);

// Only `next dev` runs as development; dev.disscount.me and production run a production build.
const provider =
  process.env.NODE_ENV === "development"
    ? new TerminalFallbackProvider(resend)
    : resend;

export const emailService = new EmailService(provider, recipientSendLog);
