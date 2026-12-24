import { act, cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import PushAskCard from "@/components/custom/push/push-ask-card";
import { sayWatchedOnAskCard } from "@/lib/push/ask-card-state";
import { renderWithProviders } from "@/test/render";

const { push, watches, weeklyEmail } = vi.hoisted(() => ({
  weeklyEmail: {
    isLoaded: true,
    isOn: null as boolean | null,
    day: 6,
    turn: vi.fn(async () => undefined),
  },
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
vi.mock("@/lib/weekly-email/use-weekly-email", () => ({
  useWeeklyEmail: () => weeklyEmail,
}));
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
  weeklyEmail.isOn = null;
  weeklyEmail.turn.mockReset();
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

  it("closes when the browser blocks it, and asks nothing else in its place", async () => {
    BASE.turnOn.mockImplementationOnce(async () => {
      push.current = { ...BASE, permission: "denied" };
      return "blocked";
    });
    show();
    await userEvent.click(screen.getByRole("button", { name: "Uključi" }));

    expect(screen.queryByRole("region")).toBeNull();
  });

  it("shows an iPhone tab how to add the app instead of asking", async () => {
    show({ support: "needsHomeScreen" });

    expect(screen.queryByRole("button", { name: "Uključi" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Pokaži kako" }),
    ).toBeInTheDocument();
  });

  describe("where push cannot work", () => {
    const TITLE = "Uključi tjedni email";

    it.each([
      ["the browser blocks it", { permission: "denied" }],
      ["the browser has none", { support: "unsupported" }],
    ])("offers the weekly email when %s", async (_, state) => {
      show(state);
      expect(screen.getByRole("region", { name: TITLE })).toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Uključi" }));
      expect(weeklyEmail.turn).toHaveBeenCalledWith(true, "CARD");
      expect(BASE.turnOn).not.toHaveBeenCalled();
    });

    it.each([
      ["push is on elsewhere", { isOn: true }, null],
      ["push was turned off", { isOn: false }, null],
      ["the weekly email was turned off", {}, false],
      ["it is on already", {}, true],
    ])("asks nothing when %s", (_, state, isEmailOn) => {
      weeklyEmail.isOn = isEmailOn;
      show({ permission: "denied", ...state });

      expect(screen.queryByRole("region")).toBeNull();
    });

    it("keeps an iPhone's browser on how to add the app", () => {
      show({ support: "needsHomeScreen" });

      expect(screen.queryByRole("region", { name: TITLE })).toBeNull();
      expect(
        screen.getByRole("button", { name: "Pokaži kako" }),
      ).toBeInTheDocument();
    });

    it("takes its own no, apart from the one said to push", async () => {
      show();
      await userEvent.click(screen.getByRole("button", { name: "Ne sada" }));
      cleanup();

      show({ permission: "denied" });
      await userEvent.click(screen.getByRole("button", { name: "Ne sada" }));
      cleanup();

      show({ permission: "denied" });
      expect(screen.queryByRole("region")).toBeNull();
    });
  });
});
