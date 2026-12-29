import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import MessageSettings from "@/components/custom/settings/components/message-settings";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const { push } = vi.hoisted(() => ({
  push: { isOffered: true, isOn: false, support: "ready" },
}));
vi.mock("@/lib/push/use-push", () => ({ usePush: () => push }));
vi.mock("@/context/user-context", () => ({
  useUser: () => ({ isAuthenticated: true }),
}));

let saved: { isOn: boolean | null; day: number };
let sent: object[];

beforeEach(() => {
  push.isOffered = true;
  saved = { isOn: null, day: 6 };
  sent = [];
  server.use(
    http.get("*/api/email/me", () => HttpResponse.json(saved)),
    http.put("*/api/email/me/switch", async ({ request }) => {
      const body = (await request.json()) as { isOn: boolean };
      sent.push(body);
      saved.isOn = body.isOn;
      return new HttpResponse(null, { status: 204 });
    }),
  );
});

function weeklySwitch() {
  return screen.getByRole("switch", { name: "Tjedni email" });
}

describe("MessageSettings", () => {
  it("turns the weekly email on at once, and then shows its day", async () => {
    renderWithProviders(<MessageSettings showPush />);
    await waitFor(() => expect(weeklySwitch()).toBeEnabled());
    expect(screen.queryByRole("combobox")).toBeNull();

    await userEvent.click(weeklySwitch());

    expect(sent).toEqual([
      expect.objectContaining({
        isOn: true,
        locale: "hr",
        choice: expect.objectContaining({ source: "SETTINGS" }),
      }),
    ]);
    expect(
      await screen.findByRole("combobox", { name: "Dan" }),
    ).toHaveTextContent("subota");
  });

  it("goes back and says so when the change failed", async () => {
    server.use(
      http.put("*/api/email/me/switch", () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );
    renderWithProviders(<MessageSettings showPush />);
    await waitFor(() => expect(weeklySwitch()).toBeEnabled());
    await userEvent.click(weeklySwitch());

    expect(
      await screen.findByText("Promjena nije uspjela. Pokušaj ponovno."),
    ).toBeInTheDocument();
    expect(weeklySwitch()).not.toBeChecked();
  });

  it("says so when the setting did not load", async () => {
    server.use(
      http.get("*/api/email/me", () => HttpResponse.json({}, { status: 500 })),
    );
    renderWithProviders(<MessageSettings showPush />);

    expect(
      await screen.findByText("Postavka se nije učitala."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Pokušaj ponovno" }),
    ).toBeEnabled();
  });

  it("leaves push out of the account's setup", () => {
    renderWithProviders(<MessageSettings showPush={false} />);

    expect(screen.getAllByRole("switch")).toEqual([weeklySwitch()]);
  });

  it("still lets a person end the email when push is not to be had", async () => {
    push.isOffered = false;
    saved.isOn = true;
    renderWithProviders(<MessageSettings showPush />);

    expect(
      await screen.findByRole("switch", { name: "Tjedni email" }),
    ).toBeChecked();
    expect(screen.getAllByRole("switch")).toHaveLength(1);
  });

  it("offers nothing on a site that sends nothing", () => {
    push.isOffered = false;
    renderWithProviders(<MessageSettings showPush />);

    expect(screen.queryByRole("switch")).toBeNull();
  });
});
