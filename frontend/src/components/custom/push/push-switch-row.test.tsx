import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import PushSwitchRow from "@/components/custom/push/push-switch-row";
import { renderWithProviders } from "@/test/render";

const { push } = vi.hoisted(() => ({
  push: {
    current: {
      isOn: null as boolean | null,
      support: "ready",
      permission: "default",
      isReachable: false,
      turnOn: vi.fn(async () => "on"),
      turnOff: vi.fn(async () => undefined),
    },
  },
}));

vi.mock("@/lib/push/use-push", () => ({ usePush: () => push.current }));

const BASE = push.current;

function show(state: Partial<typeof BASE> = {}) {
  push.current = { ...BASE, ...state };
  renderWithProviders(
    <PushSwitchRow description="Najviše jedna dnevno." source="SETTINGS" />,
  );

  return screen.getByRole("switch", { name: "Obavijesti aplikacije" });
}

describe("PushSwitchRow", () => {
  it("turns push on and off for the account", async () => {
    await userEvent.click(show());
    expect(BASE.turnOn).toHaveBeenCalledWith("SETTINGS");
  });

  it("can always be turned off, also where the browser blocks it", async () => {
    const control = show({ isOn: true, permission: "denied" });
    expect(control).toBeEnabled();

    await userEvent.click(control);
    expect(BASE.turnOff).toHaveBeenCalledOnce();
  });

  it("says so when turning off failed, also where the browser blocks it", async () => {
    BASE.turnOff.mockRejectedValueOnce(new Error("offline"));
    await userEvent.click(show({ isOn: true, permission: "denied" }));

    expect(screen.getByRole("status")).not.toHaveTextContent("blokirane");
    expect(screen.getByRole("status")).not.toBeEmptyDOMElement();
  });

  it("cannot be turned on while blocked, and says where to change that", () => {
    expect(show({ permission: "denied" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("blokirane");
  });

  it("offers to allow this device when the account is on elsewhere, as no new choice", async () => {
    expect(show({ isOn: true })).toBeChecked();

    await userEvent.click(
      screen.getByRole("button", { name: "Dopusti na ovom uređaju" }),
    );
    expect(BASE.turnOn).toHaveBeenLastCalledWith(undefined);
  });

  it("says so when turning on failed", async () => {
    BASE.turnOn.mockResolvedValueOnce("failed");
    await userEvent.click(show());

    expect(screen.getByRole("status")).toHaveTextContent(
      "Uključivanje nije uspjelo. Pokušaj ponovno.",
    );
  });
});
