// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";

import { dropSharedTrace } from "@/lib/sentry/browser/drop-shared-trace";

function traceTags() {
  return document.querySelectorAll("meta").length;
}

describe("dropSharedTrace", () => {
  beforeEach(() => {
    document.head.innerHTML =
      '<meta name="sentry-trace" content="a-b-1"><meta name="baggage" content="c">';
  });

  it("forgets the trace in a page other visitors received too", () => {
    dropSharedTrace("/en/products/3850102101017");

    expect(traceTags()).toBe(0);
  });

  it("keeps the trace of a page made for this visit", () => {
    dropSharedTrace("/shopping-lists/7f3c");

    expect(traceTags()).toBe(2);
  });
});
