import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useFailedAccountData } from "@/hooks/runtime/use-failed-account-data";

const state = vi.hoisted(() => ({
  isRestoring: false,
  hasUnverifiedAccount: false,
  recheckSession: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useIsRestoring: () => state.isRestoring,
}));
vi.mock("@/context/user-context", () => ({ useUser: () => state }));

const NEVER_ASKED = {
  data: undefined,
  isError: false,
  isFetching: false,
  isPaused: false,
  refetch: vi.fn(),
};
const FAILED = { ...NEVER_ASKED, isError: true };

function failedData(query: Parameters<typeof useFailedAccountData>[0]) {
  return renderHook(() => useFailedAccountData(query)).result.current;
}

function hasFailed(query: Parameters<typeof useFailedAccountData>[0]) {
  return failedData(query).hasFailed;
}

describe("useFailedAccountData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(state, { isRestoring: false, hasUnverifiedAccount: false });
  });

  it("is true when the request failed with nothing saved", () => {
    expect(hasFailed(FAILED)).toBe(true);
  });

  it("is true when the session check failed, so nothing was asked for", () => {
    state.hasUnverifiedAccount = true;

    expect(hasFailed(NEVER_ASKED)).toBe(true);
  });

  it("is true when the connection dropped and the request waits for it", () => {
    expect(hasFailed({ ...NEVER_ASKED, isPaused: true })).toBe(true);
  });

  it("keeps saved data on screen when only its refresh failed", () => {
    expect(hasFailed({ ...FAILED, data: [] })).toBe(false);
  });

  it("waits for a retry and for the saved copy", () => {
    expect(hasFailed({ ...FAILED, isFetching: true })).toBe(false);

    state.isRestoring = true;
    expect(hasFailed(FAILED)).toBe(false);
  });

  it("is false before a signed-out visitor asks for anything", () => {
    expect(hasFailed(NEVER_ASKED)).toBe(false);
  });

  it("asks for the data again, and for the session too when its check failed", () => {
    failedData(FAILED).retry();
    expect(FAILED.refetch).toHaveBeenCalledOnce();
    expect(state.recheckSession).not.toHaveBeenCalled();

    state.hasUnverifiedAccount = true;
    failedData(NEVER_ASKED).retry();
    expect(FAILED.refetch).toHaveBeenCalledTimes(2);
    expect(state.recheckSession).toHaveBeenCalledOnce();
  });
});
