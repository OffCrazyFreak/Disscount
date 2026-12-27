import * as Sentry from "@sentry/nextjs";

/** Reports at once instead of after the SDK's download, so a test can check the report it just caused. */
export function withBrowserSentry(run: (sentry: typeof Sentry) => void) {
  run(Sentry);
}
