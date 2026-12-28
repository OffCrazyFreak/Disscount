import { ReactElement } from "react";

export interface IEmailMessage {
  to: string;
  replyTo?: string;
  subject: string;
  react: ReactElement;
  /** Our own plain text, where the one made from the HTML would read badly. */
  text?: string;
  headers?: Record<string, string>;
  // Dedupes retries of the same logical send; providers that lack support may ignore it.
  idempotencyKey?: string;
}

export interface IEmailResult {
  id: string | null;
  error: string | null;
  /** What the provider calls the error, and its HTTP status; without a status it may have been sent. */
  errorName?: string;
  errorStatus?: number | null;
}

// Service and templates depend only on this, so the sender swaps in one file.
export interface IEmailProvider {
  send(message: IEmailMessage): Promise<IEmailResult>;
}
