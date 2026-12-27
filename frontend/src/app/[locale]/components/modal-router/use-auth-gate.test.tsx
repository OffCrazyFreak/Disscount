import { describe, expect, it } from "vitest";

import useAuthGate from "@/app/[locale]/components/modal-router/use-auth-gate";
import type { ModalTarget } from "@/lib/modal/modal-registry";
import { renderHookWithProviders } from "@/test/render";

function duringFirstCheck(target: ModalTarget, isExpectedSignedOut: boolean) {
  const { result } = renderHookWithProviders(() =>
    useAuthGate({
      target,
      canOpenTarget: false,
      isLoading: true,
      isExpectedSignedOut,
    }),
  );

  return result.current.showAuthModal;
}

describe("useAuthGate during the first session check", () => {
  it("opens the login a visitor asked for, on a device that remembers nobody", () => {
    expect(duringFirstCheck({ name: "login" }, true)).toBe(true);
  });

  it("does not ask for a login while a session may still answer", () => {
    expect(duringFirstCheck({ name: "login" }, false)).toBe(false);
    expect(duringFirstCheck({ name: "settings", tab: "profil" }, true)).toBe(
      false,
    );
  });
});
