import { act, waitFor } from "@testing-library/react";
import { QueryClient, type FetchStatus } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  type IProductRead,
  useNearbyProducts,
} from "@/lib/cijene-api/nearby/use-nearby-products";
import type { ProductResponse } from "@/lib/cijene-api/schemas";
import type { INearbyProduct } from "@/lib/offline/prices/lookup/find-nearby";
import { httpStatusError } from "@/lib/api/http-status-error";
import { renderHookWithProviders } from "@/test/render";

const EAN = "036000291452";
const FILE_KEY = "36000291452";

const phone = vi.hoisted(() => ({ ask: vi.fn() }));

vi.mock("@/lib/offline/prices/lookup/ask-nearby", () => ({
  askNearby: phone.ask,
}));

vi.mock("@/lib/offline/prices/files/price-files-store", () => ({
  readHeld: async () => ({
    day: "2026-12-24",
    prices: [],
    names: [],
    heldSince: 1_000,
  }),
}));

function price(store: string, priceCents: number, specialCents?: number) {
  return {
    productId: 1,
    chain: "konzum",
    store,
    date: "2026-12-24",
    priceCents,
    specialCents: specialCents ?? null,
  };
}

const onPhone: INearbyProduct = {
  askedKey: FILE_KEY,
  product: {
    id: 1,
    key: FILE_KEY,
    name: "Mlijeko",
    brand: null,
    amount: "1",
    unit: "l",
  },
  prices: [price("1", 200), price("2", 220, 150), price("9", 210)],
};

function online(priceDate: string) {
  return {
    ean: EAN,
    aisle_id: "dairy",
    chains: [{ chain: "konzum", name: "Mlijeko 1 l", price_date: priceDate }],
  } as ProductResponse;
}

function read(
  fetchStatus: FetchStatus,
  data?: ProductResponse,
  error: unknown = null,
  dataUpdatedAt = 2_000,
): IProductRead {
  return { fetchStatus, data, error, dataUpdatedAt };
}

const EANS = [EAN];

let reads: IProductRead[];

function renderNearby(first: IProductRead) {
  reads = [first];

  return renderHookWithProviders(() => useNearbyProducts(EANS, reads));
}

beforeEach(() => {
  phone.ask.mockReset().mockResolvedValue([onPhone]);
});

afterEach(() => vi.useRealTimers());

describe("products from the files on this phone", () => {
  it("ends a failed lookup once and lets the next scan retry", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
    });
    const paused = [read("paused")];
    function scan() {
      return renderHookWithProviders(() => useNearbyProducts(EANS, paused), {
        queryClient,
      });
    }
    phone.ask.mockRejectedValueOnce(new Error("worker timed out"));
    const first = scan();
    await waitFor(() => expect(phone.ask).toHaveBeenCalled());
    await waitFor(() => expect(first.result.current.isLooking).toBe(false));
    expect(phone.ask).toHaveBeenCalledOnce();
    first.unmount();

    const next = scan();
    await waitFor(() =>
      expect(next.result.current.products.has(EAN)).toBe(true),
    );
    expect(phone.ask).toHaveBeenCalledTimes(2);
  });

  it("stand in without a connection, with the shelf prices of the kept stores", async () => {
    const { result } = renderNearby(read("paused", online("2026-12-23")));

    await waitFor(() => expect(result.current.day).toBe("2026-12-24"));
    expect(result.current.products.get(EAN)).toMatchObject({
      ean: EAN,
      name: "Mlijeko",
      aisle_id: "dairy",
      chains: [
        {
          name: "Mlijeko 1 l",
          min_price: 1.5,
          max_price: 2.1,
          avg_price: 1.87,
        },
      ],
    });
  });

  it("checks prices again when a tab stays open past midnight UTC", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2026-12-27T23:59:58Z"));
    phone.ask.mockResolvedValueOnce([onPhone]).mockResolvedValue([]);
    const { result } = renderNearby(read("paused"));

    await waitFor(() => expect(result.current.products.size).toBe(1));
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await waitFor(() => expect(phone.ask).toHaveBeenCalledTimes(2));
    expect(result.current.products.size).toBe(0);
  });

  it("never replace online prices of the same day", async () => {
    const { result } = renderNearby(read("paused", online("2026-12-24")));

    await waitFor(() => expect(phone.ask).toHaveBeenCalled());
    await act(async () => undefined);
    expect(result.current.products.size).toBe(0);
  });

  it("wait 2 seconds for a slow connection and leave once the online answer is there", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result, rerender } = renderNearby(read("fetching"));

    await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(phone.ask).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(1_500));
    await waitFor(() => expect(result.current.products.size).toBe(1));

    reads = [read("idle", online("2026-12-24"))];
    rerender();
    expect(result.current.products.size).toBe(0);
  });

  it("stay while a failed read is tried again", async () => {
    const { result, rerender } = renderNearby(
      read("idle", undefined, new AxiosError("Network Error")),
    );

    await waitFor(() => expect(result.current.products.size).toBe(1));

    reads = [read("fetching")];
    rerender();
    expect(result.current.products.size).toBe(1);
  });

  it.each([429, 503])("stand in when the server answers %i", async (status) => {
    const { result } = renderNearby(
      read("idle", undefined, httpStatusError("busy", status)),
    );

    await waitFor(() => expect(result.current.products.size).toBe(1));
  });

  it("never stand in for a product the server does not know", async () => {
    reads = [
      read("paused"),
      read("idle", undefined, httpStatusError("unknown", 404)),
    ];
    const eans = ["12345678", EAN];
    const { result } = renderHookWithProviders(() =>
      useNearbyProducts(eans, reads),
    );

    await waitFor(() => expect(phone.ask).toHaveBeenCalled());
    await waitFor(() => expect(result.current.isLooking).toBe(false));
    expect(result.current.products.size).toBe(0);
  });

  it("say that the phone is still looking until it has answered", async () => {
    let answer: (found: INearbyProduct[]) => void = () => undefined;
    phone.ask.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result } = renderNearby(read("paused"));

    await waitFor(() => expect(phone.ask).toHaveBeenCalled());
    expect(result.current.isLooking).toBe(true);

    await act(async () => answer([]));
    await waitFor(() => expect(result.current.isLooking).toBe(false));
  });

  it("leave an answer from before the files alone, as it covers every store", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { result } = renderNearby(
      read("idle", online("2026-12-23"), null, 500),
    );

    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(result.current.products.size).toBe(0);
    expect(phone.ask).not.toHaveBeenCalled();
  });

  it("replace an older answer the service worker had kept", async () => {
    const { result } = renderNearby(read("idle", online("2026-12-22")));

    await waitFor(() => expect(result.current.products.size).toBe(1));
  });
});
