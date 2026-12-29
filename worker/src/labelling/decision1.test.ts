import { afterEach, describe, expect, it, vi } from "vitest";

import { decide, DecisionRefused, DecisionsStopped } from "./decision1.js";

const ROW = {
  names: ["Milka čokolada 100 g"],
  brand: "Milka",
  chainCategories: [],
  chains: "konzum",
};

const ANSWER = {
  answers: { type: { choice: "chocolate-tablet", confidence: 0.93 } },
};

function respond(...replies: ([number, unknown] | Error)[]) {
  const fetch = vi.fn();

  for (const reply of replies) {
    if (reply instanceof Error) {
      fetch.mockRejectedValueOnce(reply);
      continue;
    }

    const [status, body] = reply;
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
      await decide("key", ROW, ["chocolate-tablet", "biscuits"], {
        wait: noWait,
      }),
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

  it("shows the intended category examples after a split", async () => {
    const fetch = respond([200, ANSWER]);
    await decide("key", ROW, [
      "chocolate-tablet",
      "candles",
      "home-decor-frames-vases",
      "games-puzzles-hobby",
      "books",
      "pens-markers",
    ]);

    const body = JSON.parse(fetch.mock.calls[0]![1].body as string);
    const examples = body.questions.type.criteria;
    expect(examples.candles).not.toContain("svijećnjak");
    expect(examples["home-decor-frames-vases"]).toContain("svijećnjak");
    expect(examples["games-puzzles-hobby"]).not.toContain("bojanka");
    expect(examples.books).toContain("bojanka");
    expect(examples["pens-markers"]).toContain("gumica");
  });

  it("waits out the per-minute limit and tries again", async () => {
    respond(
      [
        429,
        {
          error: { code: "rate_limit_exceeded", message: "Too many requests" },
        },
      ],
      [200, ANSWER],
    );

    expect(
      (await decide("key", ROW, ["chocolate-tablet"], { wait: noWait })).type,
    ).toBe("chocolate-tablet");
  });

  it("stops at once on a billed project or a used-up day", async () => {
    respond([
      402,
      {
        error: { code: "payment_required", message: "Prepay credit depleted" },
      },
    ]);
    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionsStopped);

    const fetch = respond([
      429,
      { error: { code: "quota_exceeded", message: "Daily quota" } },
    ]);
    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionsStopped);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("tries again after a network failure and sends at most five names", async () => {
    const fetch = respond(new TypeError("fetch failed"), [200, ANSWER]);
    const names = ["a1", "a2", "a3", "a4", "a5", "a6"];

    await decide("key", { ...ROW, names }, ["chocolate-tablet"], {
      wait: noWait,
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(
      JSON.parse(JSON.parse(fetch.mock.calls[1]![1].body as string).input)
        .names,
    ).toEqual(names.slice(0, 5));
  });

  it("marks a question Decision 1 refuses, so it is not asked again", async () => {
    respond([
      400,
      { error: { code: "invalid_request", message: "Bad value" } },
    ]);

    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionRefused);
  });

  it("stops on a bad key or a billing problem, which every question would hit", async () => {
    respond([
      401,
      { error: { code: "authentication", message: "API key not valid" } },
    ]);
    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionsStopped);

    respond([
      400,
      { error: { code: "failed_precondition", message: "Billing disabled" } },
    ]);
    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionsStopped);
  });

  it("refuses a confidence outside 0 to 1", async () => {
    respond([
      200,
      { answers: { type: { choice: "chocolate-tablet", confidence: 1.2 } } },
    ]);

    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionRefused);
  });

  it("tries again when the answer arrives cut off", async () => {
    const fetch = respond([200, '{"answers": {"type"'], [200, ANSWER]);

    expect(
      (await decide("key", ROW, ["chocolate-tablet"], { wait: noWait })).type,
    ).toBe("chocolate-tablet");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("reads the error code from a long body", async () => {
    respond([
      429,
      { error: { code: "quota_exceeded", message: "x".repeat(500) } },
    ]);

    await expect(
      decide("key", ROW, ["chocolate-tablet"], { wait: noWait }),
    ).rejects.toThrow(DecisionsStopped);
  });

  it("gives up instead of waiting past the run's time", async () => {
    const fetch = respond(
      [429, { error: { code: "rate_limit_exceeded" } }],
      [200, ANSWER],
    );

    await expect(
      decide("key", ROW, ["chocolate-tablet"], {
        wait: noWait,
        timeLeft: () => 30_000,
      }),
    ).rejects.toThrow("rate_limit_exceeded");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
