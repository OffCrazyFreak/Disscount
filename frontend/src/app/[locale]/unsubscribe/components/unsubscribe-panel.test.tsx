import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";

import UnsubscribePanel from "@/app/[locale]/unsubscribe/components/unsubscribe-panel";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const OFF = "*/api/weekly-email/unsubscribe";

function answerOff(body: object, status = 200) {
  server.use(http.post(OFF, () => HttpResponse.json(body, { status })));
}

function heading() {
  return screen.getByRole("heading", { level: 1 });
}

async function press(name: string) {
  await userEvent.click(screen.getByRole("button", { name }));
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", "/unsubscribe?token=v1.a.b");
});

describe("UnsubscribePanel", () => {
  it("changes nothing before the button, then offers to take it back", async () => {
    const tokens: (string | null)[] = [];
    server.use(
      http.post(OFF, ({ request }) => {
        tokens.push(new URL(request.url).searchParams.get("token"));
        return HttpResponse.json({ undoToken: "undo" });
      }),
      http.post("*/api/weekly-email/resubscribe", async ({ request }) => {
        expect(await request.json()).toEqual({ token: "undo", locale: "hr" });
        return HttpResponse.json({ status: true });
      }),
    );
    renderWithProviders(<UnsubscribePanel />);
    expect(heading()).toHaveTextContent("Isključiti tjedni email?");
    expect(tokens).toEqual([]);

    await press("Isključi tjedni email");
    await waitFor(() => expect(heading()).toHaveFocus());
    expect(heading()).toHaveTextContent("Gotovo, tjedni email je isključen.");
    expect(tokens).toEqual(["v1.a.b"]);

    await press("Ponovno uključi");
    await waitFor(() =>
      expect(heading()).toHaveTextContent("Tjedni email je opet uključen."),
    );
  });

  it("offers nothing to take back when it was off already", async () => {
    answerOff({ undoToken: null });
    renderWithProviders(<UnsubscribePanel />);
    await press("Isključi tjedni email");

    await waitFor(() => expect(heading()).toHaveTextContent("Gotovo"));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leads to settings once it is too late to take it back", async () => {
    answerOff({ undoToken: "old" });
    server.use(
      http.post("*/api/weekly-email/resubscribe", () =>
        HttpResponse.json({}, { status: 400 }),
      ),
    );
    renderWithProviders(<UnsubscribePanel />);
    await press("Isključi tjedni email");
    await press("Ponovno uključi");

    expect(await screen.findByRole("link")).toHaveTextContent(
      "Otvori postavke",
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the button when it failed, and says so", async () => {
    answerOff({}, 503);
    renderWithProviders(<UnsubscribePanel />);
    await press("Isključi tjedni email");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Nije uspjelo."),
    );
    expect(
      screen.getByRole("button", { name: "Isključi tjedni email" }),
    ).toBeEnabled();
  });

  it("leads to settings from a link that does not work", async () => {
    answerOff({}, 400);
    renderWithProviders(<UnsubscribePanel />);
    await press("Isključi tjedni email");

    await waitFor(() =>
      expect(heading()).toHaveTextContent("Ovaj link ne radi."),
    );
    expect(screen.getByRole("link")).toHaveTextContent("Otvori postavke");
  });

  it("says the same when the address holds no token", () => {
    window.history.replaceState(null, "", "/unsubscribe");
    renderWithProviders(<UnsubscribePanel />);

    expect(heading()).toHaveTextContent("Ovaj link ne radi.");
  });
});
