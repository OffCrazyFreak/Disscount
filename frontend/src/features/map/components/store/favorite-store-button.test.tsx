import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw/http";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FavoriteStoreButton from "@/features/map/components/store/favorite-store-button";
import { setCacheIdentity } from "@/lib/offline/cache/cache-identity";
import {
  getQueuedChanges,
  resetQueueStateForTests,
} from "@/lib/offline/queue/queue-state";
import { bindListQueue } from "@/lib/offline/queue/sending/queue-sender";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

// The session is a boundary the suite cannot run: signed in, unless a test says it is unchecked.
const session = vi.hoisted(() => ({ isAuthenticated: true }));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ ...session, canShowAccountData: true }),
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

function favorites(keys: string[]) {
  return keys.map((storeKey) => ({ id: storeKey, storeKey }));
}

function renderButtons(...storeKeys: string[]) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  bindListQueue(queryClient, async () => "same");

  const view = renderWithProviders(
    <>
      {storeKeys.map((storeKey) => (
        <FavoriteStoreButton key={storeKey} storeKey={storeKey} />
      ))}
    </>,
    { queryClient },
  );

  return { ...view, queryClient };
}

describe("FavoriteStoreButton", () => {
  beforeEach(() => {
    vi.mocked(toast.error).mockClear();
    resetQueueStateForTests();
    setCacheIdentity("user-1");
    session.isAuthenticated = true;
  });

  it("adds the store to the saved list and shows it as pressed", async () => {
    let stored = ["lidl:1"];
    let saved: unknown;
    server.use(
      http.get("*/api/favorite-stores/me", () =>
        HttpResponse.json(favorites(stored)),
      ),
      http.put("*/api/favorite-stores/bulk", async ({ request }) => {
        saved = await request.json();
        stored = (saved as { stores: { storeKey: string }[] }).stores.map(
          (store) => store.storeKey,
        );
        return HttpResponse.json(favorites(stored));
      }),
    );
    const user = userEvent.setup();
    renderButtons("konzum:2");

    await user.click(
      await screen.findByRole("button", { name: "Dodaj u omiljene" }),
    );

    await waitFor(() =>
      expect(saved).toEqual({
        stores: [{ storeKey: "lidl:1" }, { storeKey: "konzum:2" }],
      }),
    );
    expect(
      await screen.findByRole("button", { name: "Ukloni iz omiljenih" }),
    ).toBeInTheDocument();
  });

  it("refuses an eleventh favourite without asking the server", async () => {
    const ten = Array.from({ length: 10 }, (_, i) => `spar:${i}`);
    server.use(
      http.get("*/api/favorite-stores/me", () =>
        HttpResponse.json(favorites(ten)),
      ),
    );
    const user = userEvent.setup();
    renderButtons("spar:0", "konzum:2");

    await screen.findByRole("button", { name: "Ukloni iz omiljenih" });
    await user.click(screen.getByRole("button", { name: "Dodaj u omiljene" }));

    expect(toast.error).toHaveBeenCalledWith(
      "Možeš imati najviše 10 omiljenih trgovina.",
    );
  });

  it("does not save before the saved list has loaded", async () => {
    const put = vi.fn();
    server.use(
      http.get("*/api/favorite-stores/me", () => new Promise<never>(() => {})),
      http.put("*/api/favorite-stores/bulk", () => {
        put();
        return HttpResponse.json([]);
      }),
    );
    const user = userEvent.setup();
    renderButtons("konzum:2");

    await user.click(screen.getByRole("button", { name: "Dodaj u omiljene" }));

    expect(toast.error).toHaveBeenCalledWith(
      "Spremanje nije uspjelo. Pokušaj ponovno.",
    );
    expect(put).not.toHaveBeenCalled();
  });

  it("keeps the choice to send later when there is no connection", async () => {
    server.use(
      http.get("*/api/favorite-stores/me", () =>
        HttpResponse.json(favorites(["spar:0"])),
      ),
      http.put("*/api/favorite-stores/bulk", () => HttpResponse.error()),
    );
    const user = userEvent.setup();
    const first = renderButtons("spar:0");

    await user.click(
      await screen.findByRole("button", { name: "Ukloni iz omiljenih" }),
    );

    expect(
      await screen.findByRole("button", { name: "Dodaj u omiljene" }),
    ).toBeInTheDocument();
    expect(getQueuedChanges()).toMatchObject([
      { change: { kind: "favoritesPut", storeKeys: [] } },
    ]);
    expect(toast.error).not.toHaveBeenCalled();

    // A fresh fetch answers with the old list, so the waiting choice is laid over it.
    first.unmount();
    renderButtons("spar:0");

    expect(
      await screen.findByRole("button", { name: "Dodaj u omiljene" }),
    ).toBeInTheDocument();
  });

  it("stars from the saved list when the app opened with no network", async () => {
    session.isAuthenticated = false;
    server.use(http.all("*/api/*", () => HttpResponse.error()));
    const user = userEvent.setup();
    const { queryClient } = renderButtons("spar:0");
    queryClient.setQueryData(["favoriteStores"], favorites([]));

    await user.click(
      await screen.findByRole("button", { name: "Dodaj u omiljene" }),
    );

    await waitFor(() =>
      expect(getQueuedChanges()).toMatchObject([
        { change: { kind: "favoritesPut", storeKeys: ["spar:0"] } },
      ]),
    );
  });

  it("does not build on a stale list it cannot refetch", async () => {
    session.isAuthenticated = false;
    const user = userEvent.setup();
    const { queryClient } = renderButtons("spar:0");
    queryClient.setQueryData(["favoriteStores"], favorites([]));
    await queryClient.invalidateQueries({ queryKey: ["favoriteStores"] });

    await user.click(
      await screen.findByRole("button", { name: "Dodaj u omiljene" }),
    );

    expect(toast.error).toHaveBeenCalledWith(
      "Spremanje nije uspjelo. Pokušaj ponovno.",
    );
    expect(getQueuedChanges()).toHaveLength(0);
  });

  it("still saves after a refresh of the list has failed", async () => {
    const put = vi.fn();
    server.use(
      http.get("*/api/favorite-stores/me", () =>
        HttpResponse.json(favorites(["spar:0"])),
      ),
      http.put("*/api/favorite-stores/bulk", () => {
        put();
        return HttpResponse.json(favorites([]));
      }),
    );
    const user = userEvent.setup();
    const { queryClient } = renderButtons("spar:0");
    await screen.findByRole("button", { name: "Ukloni iz omiljenih" });

    server.use(
      http.get("*/api/favorite-stores/me", () => HttpResponse.error()),
    );
    await queryClient.refetchQueries({ queryKey: ["favoriteStores"] });
    await user.click(
      screen.getByRole("button", { name: "Ukloni iz omiljenih" }),
    );

    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(toast.error).not.toHaveBeenCalled();
  });
});
