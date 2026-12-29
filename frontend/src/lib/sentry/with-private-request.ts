import * as Sentry from "@sentry/nextjs";

type Scope = Sentry.Scope;

/** For a request whose body holds personal data: Sentry attaches bodies by default, so this leaves the request out. */
export function withPrivateRequest(report: (scope: Scope) => void) {
  Sentry.withScope((scope) => {
    scope.addEventProcessor((event) => ({ ...event, request: undefined }));
    report(scope);
  });
}
