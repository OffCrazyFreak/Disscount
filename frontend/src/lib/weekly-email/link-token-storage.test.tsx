import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let moveUnsubscribeTokenOutOfUrl: () => void;
let readUnsubscribeToken: () => string | null;

/** A page load, which starts with nothing in memory. */
async function load() {
  vi.resetModules();
  ({ moveUnsubscribeTokenOutOfUrl, readUnsubscribeToken } =
    await import("@/lib/weekly-email/link-token-storage"));
}

function visit(address: string) {
  window.history.replaceState(null, "", address);
}

beforeEach(async () => {
  sessionStorage.clear();
  await load();
});
afterEach(() => {
  vi.restoreAllMocks();
  visit("/");
});

describe("moveUnsubscribeTokenOutOfUrl", () => {
  it.each(["/unsubscribe", "/de/unsubscribe"])(
    "keeps the token of %s out of the address, where the page still finds it after a reload",
    async (page) => {
      visit(`${page}?token=v1.a.b&utm_source=mail`);

      moveUnsubscribeTokenOutOfUrl();
      expect(window.location.search).toBe("?utm_source=mail");
      expect(readUnsubscribeToken()).toBe("v1.a.b");

      await load();
      expect(readUnsubscribeToken()).toBe("v1.a.b");
    },
  );

  it("leaves another page's token alone", () => {
    visit("/?modal=reset-password&token=abc");

    moveUnsubscribeTokenOutOfUrl();
    expect(window.location.search).toContain("token=abc");
  });

  it("works with the new link where storage is blocked and holds an old one", () => {
    sessionStorage.setItem("pingai-unsubscribe-token", "v1.old");
    visit("/unsubscribe?token=v1.new");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });

    moveUnsubscribeTokenOutOfUrl();
    expect(window.location.search).toBe("");
    expect(readUnsubscribeToken()).toBe("v1.new");
  });
});
