import * as Sentry from "@sentry/node";

import type { IUpstreamChange } from "./upstream/find-changes.js";
import type { SendChanges } from "./upstream/outbox.js";

const FLUSH_TIMEOUT_MS = 5_000;

// The SDK drops events past 64 waiting ones.
const BATCH_SIZE = 50;

/** A blank SENTRY_DSN sends nothing. */
export function startSentry(env: NodeJS.ProcessEnv = process.env) {
  Sentry.init({
    dsn: env.SENTRY_DSN || undefined,
    // Unset, the SDK would file it under production.
    environment: env.SENTRY_ENVIRONMENT || "local",
    // Only what is reported by hand: the defaults also watch every request and change how a crash ends the process.
    defaultIntegrations: false,
    // With a stack Sentry titles a message after the function that sent it.
    attachStacktrace: false,
    initialScope: { tags: { service: "worker" } },
  });
}

/** Sentry's own flush also ends well when Sentry refused the events, so each answer is checked. */
async function sendBatch(changes: IUpstreamChange[]) {
  const accepted = new Set<string | undefined>();
  const stopListening = Sentry.getClient()?.on(
    "afterSendEvent",
    (event, { statusCode = 0 }) => {
      if (statusCode >= 200 && statusCode < 300) accepted.add(event.event_id);
    },
  );

  const sent = changes.map((change) => {
    const { title, sources } = change;
    const id = Sentry.captureMessage(title, {
      // Sentry emails only about high priority issues, and anything below an error starts lower.
      level: "error",
      // With the chains, or the same column reaching another chain later would join an old issue unseen.
      fingerprint: [title, ...sources],
      extra: { sources },
    });

    return { change, id };
  });

  await flushSentry();
  stopListening?.();

  return sent.filter(({ id }) => !accepted.has(id)).map(({ change }) => change);
}

export const sendChanges: SendChanges = async (changes) => {
  const unsent: IUpstreamChange[] = [];

  for (let start = 0; start < changes.length; start += BATCH_SIZE) {
    unsent.push(...(await sendBatch(changes.slice(start, start + BATCH_SIZE))));
  }

  return unsent;
};

export function reportFailure(error: unknown) {
  Sentry.captureException(error);
}

/** The process ends right after a run, and with it whatever was not sent yet. */
export async function flushSentry() {
  await Sentry.flush(FLUSH_TIMEOUT_MS);
}
