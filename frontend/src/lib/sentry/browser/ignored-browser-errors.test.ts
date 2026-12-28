import { describe, expect, it } from "vitest";

import { IGNORED_BROWSER_ERRORS } from "@/lib/sentry/browser/ignored-browser-errors";

function isIgnored(message: string) {
  return IGNORED_BROWSER_ERRORS.some((pattern) => pattern.test(message));
}

describe("IGNORED_BROWSER_ERRORS", () => {
  it("drops the Outlook link scanner's rejection as Sentry words it", () => {
    expect(
      isIgnored(
        "Non-Error promise rejection captured with value: Object Not Found Matching Id:3, MethodName:update, ParamCount:4",
      ),
    ).toBe(true);
  });

  it("keeps our own not-found errors", () => {
    expect(isIgnored("Object Not Found")).toBe(false);
    expect(isIgnored("Price API unavailable for product 3850104020032")).toBe(
      false,
    );
  });
});
