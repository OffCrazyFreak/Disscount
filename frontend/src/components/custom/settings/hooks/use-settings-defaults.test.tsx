import { onlineManager } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useSettingsDefaults } from "@/components/custom/settings/hooks/use-settings-defaults";
import { providers } from "@/test/render";

const account = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ accountUser: account.user }),
}));

afterEach(() => onlineManager.setOnline(true));

describe("useSettingsDefaults with no network", () => {
  it("is ready from a saved profile that holds its pins", () => {
    onlineManager.setOnline(false);
    account.user = { pinnedStores: [], pinnedPlaces: [] };

    const { result } = renderHook(useSettingsDefaults, {
      wrapper: providers({}),
    });

    expect(result.current.isReady).toBe(true);
    expect(result.current.hasFailed).toBe(false);
  });

  it("is not ready without them, or saving one pick would replace the list", () => {
    onlineManager.setOnline(false);
    account.user = { pinnedPlaces: [] };

    const { result } = renderHook(useSettingsDefaults, {
      wrapper: providers({}),
    });

    expect(result.current.isReady).toBe(false);
    expect(result.current.hasFailed).toBe(true);
  });
});
