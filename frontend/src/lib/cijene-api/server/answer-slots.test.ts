import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAnswerSlots } from "@/lib/cijene-api/server/answer-slots";

function heldCall() {
  let finish = () => {};
  const call = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );

  return { call, finish: () => finish() };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createAnswerSlots", () => {
  it("starts a waiting call only once a running one ends, oldest first", async () => {
    const slots = createAnswerSlots({ count: 1, waitMs: 1000 });
    const [first, second, third] = [heldCall(), heldCall(), heldCall()];

    const running = slots.run(first.call);
    const next = slots.run(second.call);
    void slots.run(third.call);
    await vi.advanceTimersByTimeAsync(0);
    expect(second.call).not.toHaveBeenCalled();

    first.finish();
    await running;
    await vi.advanceTimersByTimeAsync(0);
    expect(second.call).toHaveBeenCalledOnce();
    expect(third.call).not.toHaveBeenCalled();

    second.finish();
    await next;
    await vi.advanceTimersByTimeAsync(0);
    expect(third.call).toHaveBeenCalledOnce();
  });

  it("refuses a call that waited too long and never starts it", async () => {
    const slots = createAnswerSlots({ count: 1, waitMs: 1000 });
    const [first, late] = [heldCall(), heldCall()];

    const running = slots.run(first.call);
    const refused = expect(slots.run(late.call)).rejects.toMatchObject({
      status: 429,
    });
    await vi.advanceTimersByTimeAsync(1000);
    await refused;

    first.finish();
    await running;
    expect(late.call).not.toHaveBeenCalled();
    await expect(slots.run(async () => "free again")).resolves.toBe(
      "free again",
    );
  });

  it("frees the slot when a call fails", async () => {
    const slots = createAnswerSlots({ count: 1, waitMs: 1000 });

    await expect(
      slots.run(async () => {
        throw new Error("backend down");
      }),
    ).rejects.toThrow("backend down");
    await expect(slots.run(async () => "ok")).resolves.toBe("ok");
  });
});
