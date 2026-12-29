import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({ init: vi.fn() }));

vi.mock("@sentry/nextjs", () => ({
  init: sdk.init,
  addEventProcessor: vi.fn(),
  thirdPartyErrorFilterIntegration: vi.fn(),
}));

function setAutomated(isAutomated: boolean) {
  Object.defineProperty(navigator, "webdriver", {
    value: isAutomated,
    configurable: true,
  });
}

async function sentEvent() {
  await import("@/lib/sentry/browser/browser-sdk");
  const { beforeSend } = sdk.init.mock.calls[0][0];

  return beforeSend({ exception: { values: [{ value: "Network Error" }] } });
}

beforeEach(() => {
  vi.resetModules();
  sdk.init.mockClear();
});
afterEach(() => Reflect.deleteProperty(navigator, "webdriver"));

describe("the browser Sentry client", () => {
  it("sends an error from a visitor's browser", async () => {
    setAutomated(false);

    expect(await sentEvent()).not.toBeNull();
  });

  it("drops an error from a browser run by a script", async () => {
    setAutomated(true);

    expect(await sentEvent()).toBeNull();
  });
});
