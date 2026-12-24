import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PushAskCard from "@/components/custom/push/push-ask-card";
import { sayWatchedOnAskCard } from "@/lib/push/ask-card-state";
import { renderWithProviders } from "@/test/render";

const { push, watches } = vi.hoisted(() => ({
  push: {
    current: {
      isOffered: true,
      isOn: null as boolean | null,
      support: "ready",
      permission: "default",
      turnOn: vi.fn(async () => "undecided"),
    },
  },
  watches: { current: [{}] as object[] },
}));

vi.mock("@/lib/push/use-push", () => ({ usePush: () => push.current }));
vi.mock("@/i18n/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/api", () => ({
  watchlistService: {
    useGetCurrentUserWatchlist: () => ({ data: watches.current }),
  },
}));

const BASE = push.current;

function show(state: Partial<typeof BASE> = {}) {
  push.current = { ...BASE, ...state };
  renderWithProviders(<PushAskCard />);

  return screen.queryByRole("region", { name: "Uključi obavijesti" });
}

beforeEach(() => {
  localStorage.clear();
  watches.current = [{}];
  BASE.turnOn.mockClear();
});

describe("PushAskCard", () => {
  it("asks someone who watches a product and has not decided", () => {
    expect(show()).toBeInTheDocument();
  });

  it.each([
    ["off for the account", { isOn: false }],
    ["blocked in the browser", { permission: "denied" }],
    ["on and allowed here", { isOn: true, permission: "granted" }],
    ["a browser without push", { support: "unsupported" }],
    ["a site that sends none", { isOffered: false }],
  ])("stays away: %s", (_, state) => {
    expect(show(state)).toBeNull();
  });

  it("asks once more on a device that is not allowed yet while the account is on", () => {
    expect(show({ isOn: true })).toBeInTheDocument();
  });

  it("waits for the first watched product, and then says it was added", () => {
    watches.current = [];
    expect(show()).toBeNull();

    watches.current = [{}];
    act(() => void expect(sayWatchedOnAskCard()).toBe(true));

    expect(
      screen.getByText("Proizvod dodan u praćene proizvode"),
    ).toBeInTheDocument();
  });

  it("never comes back on this device after Ne sada", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Ne sada" }));
    expect(screen.queryByRole("region")).toBeNull();

    expect(show()).toBeNull();
    expect(sayWatchedOnAskCard()).toBe(false);
  });

  it("stays when the browser's question was closed without an answer", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Uključi" }));

    expect(BASE.turnOn).toHaveBeenCalledWith("CARD");
    expect(screen.getByRole("region")).toBeInTheDocument();
  });

  it("shows an iPhone tab how to add the app instead of asking", async () => {
    show({ support: "needsHomeScreen" });

    expect(screen.queryByRole("button", { name: "Uključi" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Pokaži kako" }),
    ).toBeInTheDocument();
  });
});
