import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// The upsert itself is Postgres; these pin what the route does with its answer and which key it counts.
const store = vi.hoisted(() => ({
  row: { count: 1, startedAt: 0 },
  failure: null as Error | null,
  keys: [] as string[],
}));

vi.mock("@/db", () => ({
  db: {
    insert: () => ({
      values: (values: { key: string }) => {
        store.keys.push(values.key);

        return {
          onConflictDoUpdate: () => ({
            returning: async () => {
              if (store.failure) throw store.failure;

              return [store.row];
            },
          }),
        };
      },
    }),
  },
}));

const { limitByIp } = await import("@/lib/rate-limit/limit-by-ip");

const RULE = { windowSeconds: 60, max: 3 };
const NOW = new Date("2026-11-30T10:00:00Z").getTime();

function from(forwardedFor?: string) {
  return new Request("http://localhost/api/cijene/products", {
    headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
  });
}

describe("limitByIp", () => {
  afterEach(() => {
    vi.useRealTimers();
    store.keys = [];
    store.failure = null;
  });

  it("lets a request through while the window has room", async () => {
    store.row = { count: RULE.max, startedAt: NOW };

    expect(await limitByIp(from("203.0.113.7"), "/api/x", RULE)).toBeNull();
  });

  it("answers the seconds left in the window once it is spent", async () => {
    vi.useFakeTimers({ now: NOW });
    store.row = { count: RULE.max + 1, startedAt: NOW - 45_500 };

    expect(await limitByIp(from("203.0.113.7"), "/api/x", RULE)).toBe(15);
  });

  it("never asks for less than a second", async () => {
    vi.useFakeTimers({ now: NOW });
    store.row = { count: RULE.max + 1, startedAt: NOW - 60_000 };

    expect(await limitByIp(from("203.0.113.7"), "/api/x", RULE)).toBe(1);
  });

  // The upsert restarts the count at 1 once the window has passed, so a returning visitor goes on.
  it("lets a visitor back in when a new window restarts the count", async () => {
    store.row = { count: 1, startedAt: NOW };

    expect(await limitByIp(from("203.0.113.7"), "/api/x", RULE)).toBeNull();
  });

  it("lets the request through when the table cannot be reached", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    store.failure = new Error("connection refused");

    expect(await limitByIp(from("203.0.113.7"), "/api/x", RULE)).toBeNull();
    expect(warn).toHaveBeenCalledWith("Rate limit check failed:", "Error");
  });

  it("keys by the trusted address and the route", async () => {
    await limitByIp(from("2001:db8:1:2::9"), "/api/account/register", RULE);

    expect(store.keys).toEqual([
      "2001:0db8:0001:0002::/64|app:/api/account/register",
    ]);
  });

  // better-auth counts GET /api/auth/api/x under "<address>|/api/x" and restarts that row after 10 seconds.
  it("never shares a key with a path a stranger asks better-auth for", async () => {
    await limitByIp(from("203.0.113.7"), "/api/x", RULE);

    expect(store.keys).not.toContain("203.0.113.7|/api/x");
  });

  it("puts requests with no trusted address in one shared bucket", async () => {
    await limitByIp(from(), "/api/x", RULE);
    await limitByIp(from("not an address"), "/api/x", RULE);

    expect(store.keys).toEqual([
      "no-trusted-ip|app:/api/x",
      "no-trusted-ip|app:/api/x",
    ]);
  });
});
