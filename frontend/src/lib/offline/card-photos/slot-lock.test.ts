import { describe, expect, it } from "vitest";

import { runExclusive } from "@/lib/offline/card-photos/slot-lock";

function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));

  return { open, opened };
}

describe("runExclusive", () => {
  it("runs tasks on the same key in order even when the first is slower", async () => {
    const order: string[] = [];
    const slow = gate();

    const first = runExclusive("a", async () => {
      await slow.opened;
      order.push("first");
    });
    const second = runExclusive("a", async () => {
      order.push("second");
    });

    slow.open();
    await Promise.all([first, second]);
    expect(order).toEqual(["first", "second"]);
  });

  it("does not block other keys", async () => {
    const order: string[] = [];
    const blocked = gate();

    const slow = runExclusive("a", async () => {
      await blocked.opened;
      order.push("a");
    });
    const fast = runExclusive("b", async () => {
      order.push("b");
    });

    await fast;
    blocked.open();
    await slow;
    expect(order).toEqual(["b", "a"]);
  });

  it("keeps running after a task rejects and still reports the rejection", async () => {
    const failing = runExclusive("a", () => Promise.reject(new Error("x")));
    const next = runExclusive("a", async () => "ok");

    await expect(failing).rejects.toThrow("x");
    await expect(next).resolves.toBe("ok");
  });
});
