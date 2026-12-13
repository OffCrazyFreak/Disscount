import { afterEach, describe, expect, it, vi } from "vitest";

import { decide, DecisionsStopped } from "./decision1.js";

const ROW = {
  names: ["Milka čokolada 100 g"],
  brand: "Milka",
  chainCategories: [],
  chains: "konzum",
};

const ANSWER = {
  answers: { type: { choice: "chocolate-tablet", confidence: 0.93 } },
};

function respond(...replies: [number, unknown][]) {
  const fetch = vi.fn();

  for (const [status, body] of replies) {
    fetch.mockResolvedValueOnce(
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
      }),
    );
  }

  vi.stubGlobal("fetch", fetch);

  return fetch;
}

const noWait = async () => {};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Decision 1", () => {
  it("asks one choice question over the candidates, with the input as Python's json.dumps writes it", async () => {
    const fetch = respond([200, ANSWER]);

    expect(
      await decide("key", ROW, ["chocolate-tablet", "biscuits"], noWait),
    ).toEqual({ type: "chocolate-tablet", confidence: 0.93 });

    const body = JSON.parse(fetch.mock.calls[0]![1].body as string);
    expect(body.input).toBe(
      '{"names": ["Milka čokolada 100 g"], "brand": "Milka", "chains": "konzum"}',
    );
    expect(Object.keys(body.questions.type.criteria)).toEqual([
      "chocolate-tablet",
      "biscuits",
    ]);
  });

  it("waits out the per-minute limit and tries again", async () => {
    respond([429, { error: { status: "rate_limit_exceeded" } }], [200, ANSWER]);

    expect((await decide("key", ROW, ["chocolate-tablet"], noWait)).type).toBe(
      "chocolate-tablet",
    );
  });

  it("stops at once on a billed project or a used-up day", async () => {
    respond([402, { error: { status: "payment_required" } }]);
    await expect(
      decide("key", ROW, ["chocolate-tablet"], noWait),
    ).rejects.toThrow(DecisionsStopped);

    const fetch = respond([429, { error: { status: "quota_exceeded" } }]);
    await expect(
      decide("key", ROW, ["chocolate-tablet"], noWait),
    ).rejects.toThrow(DecisionsStopped);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
