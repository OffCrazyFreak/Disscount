import { describe, expect, it, vi } from "vitest";

const { scope } = vi.hoisted(() => ({
  scope: { addEventProcessor: vi.fn(), captureException: vi.fn() },
}));
vi.mock("@sentry/nextjs", () => ({
  withScope: (work: (given: typeof scope) => void) => work(scope),
}));

const { withPrivateRequest } =
  await import("@/lib/sentry/with-private-request");

describe("withPrivateRequest", () => {
  it("reports the event without the request that holds the address", () => {
    withPrivateRequest((given) => {
      given.captureException(new Error("down"));
    });

    const [cleanUp] = scope.addEventProcessor.mock.calls[0];
    expect(
      cleanUp({ message: "down", request: { data: "ana@example.com" } }),
    ).toEqual({ message: "down", request: undefined });
    expect(scope.captureException).toHaveBeenCalledOnce();
  });
});
