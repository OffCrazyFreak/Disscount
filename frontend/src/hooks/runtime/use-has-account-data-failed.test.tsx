import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useHasAccountDataFailed } from "@/hooks/runtime/use-has-account-data-failed";

const state = vi.hoisted(() => ({
  isRestoring: false,
  hasUnverifiedAccount: false,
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
};
const FAILED = { ...NEVER_ASKED, isError: true };

function hasFailed(query: Parameters<typeof useHasAccountDataFailed>[0]) {
  return renderHook(() => useHasAccountDataFailed(query)).result.current;
}

describe("useHasAccountDataFailed", () => {
  beforeEach(() => {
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
});
