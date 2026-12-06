import * as Sentry from "@sentry/nextjs";
import {
  CancelledError,
  environmentManager,
  MutationObserver,
  onlineManager,
  QueryClient,
} from "@tanstack/react-query";
import { AxiosError, CanceledError } from "axios";
import { http, HttpResponse } from "msw/http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  getAccountSessions,
  revokeAccountSession,
} from "@/lib/api/account-sessions/queries";
import { postCardsUsed } from "@/lib/api/digital-cards/queries";
import {
  createQueryClientConfig,
  isUnexpectedFailure,
  shouldRetryQuery,
} from "@/lib/api/query-client-defaults";
import { OFFLINE_MUTATION_KEYS } from "@/lib/offline/writes/offline-mutation-keys";
import { registerOfflineMutationDefaults } from "@/lib/offline/writes/offline-mutations";
import { httpError } from "@/test/backend/http-error";
import { server } from "@/test/msw-server";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

const isServerByDefault = environmentManager.isServer();

const networkFailure = () => new AxiosError("Network Error", "ERR_NETWORK");
const parseFailure = () => z.object({ id: z.number() }).safeParse({}).error;

afterEach(() => {
  onlineManager.setOnline(true);
  environmentManager.setIsServer(() => isServerByDefault);
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("shouldRetryQuery", () => {
  it.each([400, 401, 403, 404, 409, 422])("never retries a %i", (status) => {
    expect(shouldRetryQuery(0, httpError(status))).toBe(false);
  });

  it.each([408, 429, 500, 503])("retries a %i once", (status) => {
    expect(shouldRetryQuery(0, httpError(status))).toBe(true);
    expect(shouldRetryQuery(1, httpError(status))).toBe(false);
  });

  it("retries a network failure, which React Query pauses while offline", () => {
    expect(shouldRetryQuery(0, networkFailure())).toBe(true);
  });

  it("does not retry a response that failed to parse", () => {
    expect(shouldRetryQuery(0, parseFailure())).toBe(false);
  });
});

describe("isUnexpectedFailure", () => {
  it.each([500, 502, 503])("reports a %i", (status) => {
    expect(isUnexpectedFailure(httpError(status))).toBe(true);
  });

  it.each([400, 401, 403, 404, 409, 422, 429])(
    "does not report a %i",
    (status) => {
      expect(isUnexpectedFailure(httpError(status))).toBe(false);
    },
  );

  it("reports a network failure while online", () => {
    expect(isUnexpectedFailure(networkFailure())).toBe(true);
  });

  it("does not report a network failure while offline", () => {
    onlineManager.setOnline(false);

    expect(isUnexpectedFailure(networkFailure())).toBe(false);
  });

  it("does not report a failed fetch() while offline", () => {
    onlineManager.setOnline(false);

    expect(isUnexpectedFailure(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("reports a parse failure", () => {
    expect(isUnexpectedFailure(parseFailure())).toBe(true);
  });

  it("does not report a cancelled request", () => {
    expect(isUnexpectedFailure(new CancelledError())).toBe(false);
    expect(isUnexpectedFailure(new CanceledError())).toBe(false);
    expect(isUnexpectedFailure(new DOMException("aborted", "AbortError"))).toBe(
      false,
    );
  });
});

// These call fetch directly, outside apiClient, so they must build the status error themselves.
describe("isUnexpectedFailure on fetchers outside apiClient", () => {
  async function failureOf(request: Promise<unknown>) {
    return request.then(
      () => expect.fail("the request should have failed"),
      (error: unknown) => error,
    );
  }

  it.each([
    [401, false],
    [403, false],
    [500, true],
    [503, true],
  ])("a %i listing sessions is reported: %s", async (status, reported) => {
    server.use(
      http.get("*/api/account/sessions", () =>
        HttpResponse.json(null, { status }),
      ),
    );

    const error = await failureOf(getAccountSessions());

    expect(isUnexpectedFailure(error)).toBe(reported);
  });

  it.each([
    [401, false],
    [500, true],
  ])("a %i revoking a session is reported: %s", async (status, reported) => {
    server.use(
      http.delete("*/api/account/sessions/:id", () =>
        HttpResponse.json(null, { status }),
      ),
    );

    const error = await failureOf(revokeAccountSession("session-1"));

    expect(isUnexpectedFailure(error)).toBe(reported);
  });

  it.each([
    [401, false],
    [403, false],
    [500, true],
  ])(
    "a %i from the keepalive card use flush is reported: %s",
    async (status, reported) => {
      server.use(
        http.post("*/api/digital-cards/used", () =>
          HttpResponse.json(null, { status }),
        ),
      );

      const error = await failureOf(
        postCardsUsed([{ id: "card-1", usedAt: "2026-11-03T10:00:00Z" }], {
          keepalive: true,
        }),
      );

      expect(isUnexpectedFailure(error)).toBe(reported);
    },
  );
});

describe("createQueryClientConfig", () => {
  it("reports an unexpected query failure tagged with the key root only", async () => {
    const client = new QueryClient(createQueryClientConfig());
    const error = httpError(500);

    await expect(
      client.fetchQuery({
        queryKey: ["shopping-lists", "private-id"],
        queryFn: () => Promise.reject(error),
        retry: false,
      }),
    ).rejects.toBe(error);

    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { queryKeyRoot: "shopping-lists", httpStatus: 500 },
      fingerprint: ["{{ default }}", "shopping-lists", "500"],
    });
  });

  it("reports a failing query once until it succeeds again", async () => {
    const client = new QueryClient(createQueryClientConfig());
    const queryKey = ["shoppingLists", "shared"];
    const fail = () =>
      client
        .fetchQuery({
          queryKey,
          queryFn: () => Promise.reject(httpError(502)),
          retry: false,
          staleTime: 0,
        })
        .catch(() => undefined);

    await fail();
    await fail();
    expect(Sentry.captureException).toHaveBeenCalledTimes(1);

    await client.fetchQuery({ queryKey, queryFn: () => "ok", staleTime: 0 });
    await fail();
    expect(Sentry.captureException).toHaveBeenCalledTimes(2);
  });

  it.each([
    [502, "backend_unavailable"],
    [504, "backend_timeout"],
    [503, "auth_unavailable"],
  ])(
    "leaves a %i the proxy reported itself (%s) to the server event",
    async (status, code) => {
      const client = new QueryClient(createQueryClientConfig());

      await client
        .fetchQuery({
          queryKey: ["shoppingLists"],
          queryFn: () => Promise.reject(httpError(status, { status, code })),
          retry: false,
        })
        .catch(() => undefined);

      expect(Sentry.captureException).not.toHaveBeenCalled();
    },
  );

  it("still reports a 502 from Spring or the Cijene proxy", async () => {
    const client = new QueryClient(createQueryClientConfig());
    const fail = (data: { code?: string }) =>
      client
        .fetchQuery({
          queryKey: ["products", data.code ?? "spring"],
          queryFn: () => Promise.reject(httpError(502, data)),
          retry: false,
        })
        .catch(() => undefined);

    await fail({});
    await fail({ code: "upstream_unavailable" });

    expect(Sentry.captureException).toHaveBeenCalledTimes(2);
  });

  it("applies the defaults, and a query's own staleTime wins", () => {
    const client = new QueryClient(createQueryClientConfig());
    const defaults = client.defaultQueryOptions({ queryKey: ["users"] });

    expect(defaults.staleTime).toBe(60_000);
    expect(defaults.retry).toBe(shouldRetryQuery);
    expect(
      client.defaultQueryOptions({ queryKey: ["cijene"], staleTime: 5 })
        .staleTime,
    ).toBe(5);
  });

  it("does not report a query the server answered with 404", async () => {
    const client = new QueryClient(createQueryClientConfig());

    await expect(
      client.fetchQuery({
        queryKey: ["cijene", "product"],
        queryFn: () => Promise.reject(httpError(404)),
      }),
    ).rejects.toThrow();

    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it("reports an unexpected mutation failure", async () => {
    const client = new QueryClient(createQueryClientConfig());
    const error = httpError(503);
    const observer = new MutationObserver(client, {
      mutationKey: ["watchlist", "add"],
      mutationFn: () => Promise.reject(error),
    });

    await expect(observer.mutate()).rejects.toBe(error);

    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { queryKeyRoot: "watchlist", httpStatus: 503 },
      fingerprint: ["{{ default }}", "watchlist", "503"],
    });
  });

  it("tags a mutation without a key as unknown", async () => {
    const client = new QueryClient(createQueryClientConfig());
    const observer = new MutationObserver(client, {
      mutationFn: () => Promise.reject(parseFailure()),
    });

    await expect(observer.mutate()).rejects.toBeDefined();

    expect(Sentry.captureException).toHaveBeenCalledWith(expect.anything(), {
      tags: { queryKeyRoot: "unknown", httpStatus: "none" },
      fingerprint: undefined,
    });
  });

  it("sets no gc timer during server rendering, so a finished request can be freed", () => {
    environmentManager.setIsServer(() => true);
    vi.useFakeTimers();
    const client = new QueryClient(createQueryClientConfig());

    client.setQueryData(["products", "ean"], { name: "Mlijeko" });

    expect(
      client.getQueryCache().find({ queryKey: ["products", "ean"] })?.gcTime,
    ).toBe(Infinity);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps an unwatched query for 7 days in the browser, which bounds the offline snapshot", () => {
    environmentManager.setIsServer(() => false);
    vi.useFakeTimers();
    const client = new QueryClient(createQueryClientConfig());

    client.setQueryData(["products", "ean"], { name: "Mlijeko" });

    expect(
      client.getQueryCache().find({ queryKey: ["products", "ean"] })?.gcTime,
    ).toBe(7 * 24 * 60 * 60 * 1000);
    expect(vi.getTimerCount()).toBe(1);
  });
});

describe("writes made offline", () => {
  function offlineClient() {
    onlineManager.setOnline(false);
    const client = new QueryClient(createQueryClientConfig());
    registerOfflineMutationDefaults(
      client,
      (key) => key,
      (key) => key,
    );
    return client;
  }

  it("fail at once when they are off the offline allowlist", async () => {
    const client = offlineClient();
    const write = client.getMutationCache().build(client, {
      mutationKey: ["settings", "save"],
      mutationFn: () => Promise.reject(networkFailure()),
    });

    await expect(write.execute(undefined)).rejects.toThrow("Network Error");
    expect(write.state.isPaused).toBe(false);
  });

  it("still wait for the network when they are on the allowlist", async () => {
    const client = offlineClient();
    const write = client.getMutationCache().build(client, {
      mutationKey: OFFLINE_MUTATION_KEYS.watchlistRemove,
    });

    void write.execute("watchlist-item-id");

    await vi.waitFor(() => expect(write.state.isPaused).toBe(true));
  });
});
