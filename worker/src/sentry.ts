import * as Sentry from "@sentry/node";

import type { SendChanges } from "./upstream/report-changes.js";

const FLUSH_TIMEOUT_MS = 5_000;

/** A blank SENTRY_DSN sends nothing. */
export function startSentry(env: NodeJS.ProcessEnv = process.env) {
  Sentry.init({
    dsn: env.SENTRY_DSN || undefined,
    environment: env.SENTRY_ENVIRONMENT || undefined,
    // Only what is reported by hand: the defaults also watch every request and change how a crash ends the process.
    defaultIntegrations: false,
    initialScope: { tags: { service: "worker" } },
  });
}

export const sendChanges: SendChanges = async (changes) => {
  for (const { title, sources } of changes) {
    Sentry.captureMessage(title, {
      // Sentry emails only about high priority issues, and anything below an error starts lower.
      level: "error",
      fingerprint: [title],
      extra: { sources },
    });
  }

  return flushSentry();
};

export function reportFailure(error: unknown) {
  Sentry.captureException(error);
}

/** The process ends right after a run, and with it whatever was not sent yet. */
export async function flushSentry(): Promise<boolean> {
  return !Sentry.isEnabled() || Sentry.flush(FLUSH_TIMEOUT_MS);
}
