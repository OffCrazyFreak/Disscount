import * as Sentry from "@sentry/node";

import type { SendChanges } from "./upstream/report-changes.js";

const FLUSH_TIMEOUT_MS = 5_000;

/** A blank SENTRY_DSN sends nothing. */
export function startSentry(env: NodeJS.ProcessEnv = process.env) {
  Sentry.init({
    dsn: env.SENTRY_DSN || undefined,
    // Unset, the SDK would file it under production.
    environment: env.SENTRY_ENVIRONMENT || "local",
    // Only what is reported by hand: the defaults also watch every request and change how a crash ends the process.
    defaultIntegrations: false,
    initialScope: { tags: { service: "worker" } },
  });
}

/** True only once Sentry accepted every change: a flush also ends well when it refused them. */
export const sendChanges: SendChanges = async (changes) => {
  const accepted = new Set<string | undefined>();
  const stopListening = Sentry.getClient()?.on(
    "afterSendEvent",
    (event, { statusCode = 0 }) => {
      if (statusCode >= 200 && statusCode < 300) accepted.add(event.event_id);
    },
  );

  const ids = changes.map(({ title, sources }) =>
    Sentry.captureMessage(title, {
      // Sentry emails only about high priority issues, and anything below an error starts lower.
      level: "error",
      // With the chains, or the same column reaching another chain later would join an old issue unseen.
      fingerprint: [title, ...sources],
      extra: { sources },
    }),
  );

  await flushSentry();
  stopListening?.();

  return ids.every((id) => accepted.has(id));
};

export function reportFailure(error: unknown) {
  Sentry.captureException(error);
}

/** The process ends right after a run, and with it whatever was not sent yet. */
export async function flushSentry() {
  await Sentry.flush(FLUSH_TIMEOUT_MS);
}
