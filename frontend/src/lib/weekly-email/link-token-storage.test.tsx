import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  moveUnsubscribeTokenOutOfUrl,
  readUnsubscribeToken,
} from "@/lib/weekly-email/link-token-storage";

function visit(address: string) {
  window.history.replaceState(null, "", address);
}

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  visit("/");
});

describe("moveUnsubscribeTokenOutOfUrl", () => {
  it.each(["/unsubscribe", "/de/unsubscribe"])(
    "keeps the token of %s out of the address, where the page still finds it",
    (page) => {
      visit(`${page}?token=v1.a.b&utm_source=mail`);

      expect(moveUnsubscribeTokenOutOfUrl()).toBe(false);
      expect(window.location.search).toBe("?utm_source=mail");
      expect(readUnsubscribeToken()).toBe("v1.a.b");
    },
  );

  it("leaves another page's token alone", () => {
    visit("/?modal=reset-password&token=abc");

    expect(moveUnsubscribeTokenOutOfUrl()).toBe(false);
    expect(window.location.search).toContain("token=abc");
  });

  it("says when blocked storage keeps it in the address", () => {
    visit("/unsubscribe?token=v1.a.b");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    expect(moveUnsubscribeTokenOutOfUrl()).toBe(true);
    expect(readUnsubscribeToken()).toBe("v1.a.b");
  });
});
