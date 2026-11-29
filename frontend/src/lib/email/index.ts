// Makes importing this (and RESEND_API_KEY) from a client bundle a build error.
import "server-only";

import { serverEnv } from "@/lib/server-env";
import { EmailService } from "@/lib/email/email-service";
import { ResendProvider } from "@/lib/email/resend-provider";
import { dailySendLog, recipientSendLog } from "@/lib/email/recipient-send-log";

// The only place Resend is wired in; swapping providers is this line alone.
const provider = new ResendProvider(
  serverEnv.RESEND_API_KEY,
  serverEnv.EMAIL_FROM,
);

export const emailService = new EmailService(
  provider,
  recipientSendLog,
  dailySendLog,
);
