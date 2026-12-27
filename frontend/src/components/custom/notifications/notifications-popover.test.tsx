import type { ComponentProps } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import NotificationsPopover from "@/components/custom/notifications/notifications-popover";
import {
  NotificationsProvider,
  useNotifications,
} from "@/context/notifications/notifications-context";
import type {
  ExpiringCardDto,
  PriceDropDto,
  SeenRequest,
  ShownNews,
} from "@/lib/api/types";
import {
  expiringCard,
  priceDrop,
  shopPrice,
  shownNews,
} from "@/test/fixtures/bell-fixtures";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

const profile = vi.hoisted(() => ({
  pinnedStores: [{ storeName: "Konzum" }] as { storeName: string }[],
}));

vi.mock("@/context/user-context", () => ({
  useUser: () => ({ accountUser: profile, isAuthenticated: true }),
}));

vi.mock("@/i18n/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
  Link: ({
    href,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & {
    href: string | { pathname: string; query: Record<string, string> };
  }) => (
    <a
      {...props}
      href={
        typeof href === "string"
          ? href
          : `${href.pathname}?${new URLSearchParams(href.query)}`
      }
    />
  ),
}));

const openModalUrl = vi.hoisted(() => vi.fn());
vi.mock("@/lib/modal/modal-navigation", () => ({ openModalUrl }));

let seen: ShownNews[][];

function serve(
  priceDrops: PriceDropDto[],
  watched = 1,
  expiringCards: ExpiringCardDto[] = [],
) {
  server.use(
    http.get("*/api/notifications/me", () =>
      HttpResponse.json({
        priceDrops: priceDrops.map((drop) => ({
          ...drop,
          isNew: drop.isNew && !seen.flat().some(({ id }) => id === drop.id),
        })),
        expiringCards,
        watchedPrices: [],
      }),
    ),
    http.put("*/api/notifications/me/seen", async ({ request }) => {
      seen.push(((await request.json()) as SeenRequest).news);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/watchlist/me", () =>
      HttpResponse.json(
        Array.from({ length: watched }, (_, index) => ({
          id: `watch-${index}`,
          userId: "user-1",
          productApiId: `ean-${index}`,
          watchType: "PERCENTAGE",
          thresholdValue: 10,
          createdAt: "2026-12-01T09:00:00",
          updatedAt: null,
        })),
      ),
    ),
  );
}

async function openBell(name: string | RegExp) {
  renderWithProviders(
    <NotificationsProvider>
      <NotificationsPopover />
    </NotificationsProvider>,
  );

  await userEvent.click(await screen.findByRole("button", { name }));

  return screen.findByRole("dialog");
}

beforeEach(() => {
  seen = [];
  profile.pinnedStores = [{ storeName: "Konzum" }];
});

afterEach(() => vi.useRealTimers());

describe("NotificationsPopover", () => {
  it("counts an opened bell and a tapped shop, without the page they happened on", async () => {
    const track = vi.fn((payload: (page: object) => object) =>
      payload({ url: "/products/3850000000015", title: "Maslac" }),
    );
    vi.stubGlobal("umami", { track });
    serve([priceDrop("Maslac", [shopPrice("konzum", 225)])]);

    const panel = await openBell("Obavijesti (1)");
    await userEvent.click(within(panel).getByRole("link", { name: /Konzum/ }));

    expect(track.mock.results.map(({ value }) => value)).toEqual([
      expect.objectContaining({ name: "bell-opened", url: "/", title: "" }),
      expect.objectContaining({
        name: "bell-shop-tapped",
        url: "/",
        title: "",
      }),
    ]);
    vi.unstubAllGlobals();
  });

  it("links every shop to its own view, with its best two offers and the rest counted", async () => {
    serve([
      priceDrop("Maslac", [shopPrice("konzum", 225, 219)]),
      priceDrop("Kava", [shopPrice("konzum", 240), shopPrice("lidl", 230)]),
      priceDrop("Ulje", [shopPrice("konzum", 260)]),
    ]);

    const panel = await openBell("Obavijesti (3)");
    const konzum = within(panel).getByRole("link", { name: /Konzum/ });

    expect(konzum).toHaveAccessibleName("Konzum novo 3 proizvoda");
    expect(konzum).toHaveAttribute("href", "/watchlist?shop=konzum");
    expect(konzum).toHaveTextContent(/Maslac.*od 2,19.*obično 3,00.*Kava/);
    expect(konzum).not.toHaveTextContent("Ulje");
    expect(konzum).toHaveTextContent("i još 1");
    expect(
      within(panel)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/watchlist?shop=konzum", "/watchlist?shop=lidl", "/watchlist"]);
  });

  it("counts a product in two shops once, clears on opening and keeps the marks until it closes", async () => {
    const kava = priceDrop("Kava", [
      shopPrice("konzum", 240),
      shopPrice("lidl", 230),
    ]);
    serve([kava]);

    const panel = await openBell("Obavijesti (1)");
    await waitFor(() => expect(seen).toEqual([[shownNews(kava)]]));

    expect(within(panel).getAllByText("novo")).toHaveLength(2);
    await userEvent.keyboard("{Escape}");

    const bell = await screen.findByRole("button", { name: "Obavijesti" });
    expect(bell).toHaveFocus();
    await userEvent.click(bell);
    expect(await screen.findByRole("dialog")).not.toHaveTextContent("novo");
    expect(seen).toHaveLength(1);
  });

  it("invites someone without pinned stores and shows five shops until asked for all", async () => {
    profile.pinnedStores = [];
    const chains = ["konzum", "lidl", "spar", "kaufland", "plodine", "tommy"];
    serve([
      priceDrop(
        "Kava",
        chains.map((chain) => shopPrice(chain, 240)),
        { isNew: false },
      ),
    ]);

    const panel = await openBell("Obavijesti");

    expect(
      within(panel).getByRole("heading", { name: "Jeftinije u trgovinama" }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByRole("button", { name: "Odaberi svoje trgovine" }),
    ).toBeInTheDocument();
    expect(within(panel).getAllByRole("link")).toHaveLength(6);

    await userEvent.click(
      within(panel).getByRole("button", { name: "Prikaži sve trgovine" }),
    );
    expect(within(panel).getAllByRole("link")).toHaveLength(7);
    expect(within(panel).getByRole("link", { name: /Tommy/ })).toHaveFocus();
  });

  it("marks offers that arrive after a button on the page opened it", async () => {
    const kava = priceDrop("Kava", [shopPrice("konzum", 240)]);
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    serve([kava]);
    server.use(
      http.get(
        "*/api/notifications/me",
        async () => {
          await answered;
          return HttpResponse.json({
            priceDrops: [kava],
            expiringCards: [],
            watchedPrices: [],
          });
        },
        { once: true },
      ),
    );

    function PageButton() {
      const { requestOpenBell } = useNotifications();
      return <button onClick={requestOpenBell}>open</button>;
    }

    renderWithProviders(
      <NotificationsProvider>
        <PageButton />
        <NotificationsPopover openViaContext />
      </NotificationsProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "open" }));
    const panel = await screen.findByRole("dialog");
    expect(seen).toEqual([]);

    answer();
    expect(await within(panel).findByText("novo")).toBeInTheDocument();
    await waitFor(() => expect(seen).toEqual([[shownNews(kava)]]));
    expect(within(panel).getByText("novo")).toBeInTheDocument();
  });

  it("does not say that nothing is watched when the watchlist failed to load", async () => {
    serve([]);
    server.use(
      http.get("*/api/watchlist/me", () =>
        HttpResponse.json({}, { status: 400 }),
      ),
    );

    const panel = await openBell("Obavijesti");

    await waitFor(() => expect(panel).not.toHaveTextContent("Učitavanje"));
    expect(panel).not.toHaveTextContent("Još ne pratiš");

    serve([], 2);
    await userEvent.click(
      within(panel).getByRole("button", { name: "Pokušaj ponovno" }),
    );
    expect(
      await within(panel).findByText("Danas ništa nije jeftinije"),
    ).toBeInTheDocument();
  });

  it("puts ending cards above the shops, counts them, and opens the one tapped", async () => {
    vi.setSystemTime("2026-12-24T10:00:00Z");
    const gift = expiringCard("Poklon dm", "2026-12-31");
    const last = expiringCard("Zadnji dan", "2026-12-24", { isNew: false });
    const kava = priceDrop("Kava", [shopPrice("lidl", 240)]);
    serve([kava], 1, [last, gift]);

    const panel = await openBell("Obavijesti (2)");
    expect(panel).toHaveAccessibleName("Kartice koje istječu");
    expect(panel).toHaveTextContent(
      /Zadnji dan.*Vrijedi samo još danas.*Poklon dm.*Vrijedi još 7 dana, do 31\.12\.2026\..*Jeftinije u tvojim trgovinama.*Lidl/,
    );
    await waitFor(() =>
      expect(seen).toEqual([[shownNews(kava), shownNews(gift)]]),
    );

    await userEvent.click(
      within(panel).getByRole("button", { name: "Poklon dm novo" }),
    );
    expect(openModalUrl).toHaveBeenCalledWith({
      name: "digital-card",
      action: "view",
      id: gift.cardId,
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows a card alone, with a line that nothing is cheaper", async () => {
    vi.setSystemTime("2026-12-24T10:00:00Z");
    serve([], 2, [expiringCard("Poklon dm", "2026-12-25", { isNew: false })]);

    const panel = await openBell("Obavijesti");
    expect(panel).toHaveTextContent("Vrijedi još 1 dan, do 25.12.2026.");
    expect(
      await within(panel).findByText(
        "Danas ništa nije jeftinije u tvojim trgovinama.",
      ),
    ).toBeInTheDocument();
  });

  it("helps someone with a card and no watched product to find one", async () => {
    vi.setSystemTime("2026-12-24T10:00:00Z");
    serve([], 0, [expiringCard("Poklon dm", "2026-12-25", { isNew: false })]);

    const panel = await openBell("Obavijesti");
    expect(
      await within(panel).findByRole("link", { name: "Pronađi proizvod" }),
    ).toHaveAttribute("href", "/products");
    expect(panel).toHaveTextContent("Još ne pratiš nijedan proizvod");
  });

  it("takes a card out when its last day ends while the bell is open", async () => {
    // Half a minute before midnight in Zagreb.
    vi.useFakeTimers({
      now: new Date("2026-12-24T22:59:30Z"),
      toFake: ["Date", "setTimeout", "clearTimeout"],
      shouldAdvanceTime: true,
    });
    serve([], 1, [expiringCard("Poklon dm", "2026-12-24", { isNew: false })]);
    const panel = await openBell("Obavijesti");
    expect(panel).toHaveTextContent("Vrijedi samo još danas");

    act(() => vi.advanceTimersByTime(60_000));

    expect(screen.getByRole("dialog")).not.toHaveTextContent("Poklon dm");
  });

  it.each([
    [2, "Danas ništa nije jeftinije", "/watchlist"],
    [0, "Još ne pratiš nijedan proizvod", "/products"],
  ])("with %i watched and no offer says %s", async (watched, title, href) => {
    serve([], watched);

    const panel = await openBell("Obavijesti");

    expect(
      await within(panel).findByRole("heading", { name: title }),
    ).toBeInTheDocument();
    expect(within(panel).getByRole("link")).toHaveAttribute("href", href);
  });
});
