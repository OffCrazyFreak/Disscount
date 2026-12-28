import { useSyncExternalStore, type ReactNode } from "react";
import { act } from "@testing-library/react";
import { http, HttpResponse } from "msw/http";
import { beforeEach, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { CameraScannerProvider } from "@/context/scanner-context";
import { server } from "@/test/msw-server";

/** What the mocked App Router reports. Import this file before the search bar, so its mocks win. */
export const router = {
  pathname: "/products",
  search: "",
  push: vi.fn(),
  replace: vi.fn(),
  /** Hears only of the entries written without asking the server for a page. */
  written: vi.fn(),
};

// A product field sends its search itself, before the page that shows it opens.
beforeEach(() => {
  server.use(
    http.get("*/api/cijene/products", () =>
      HttpResponse.json({ products: [] }),
    ),
  );
});

const urlListeners = new Set<() => void>();

function subscribeToUrl(listener: () => void) {
  urlListeners.add(listener);

  return () => urlListeners.delete(listener);
}

/** Moves the address of a page already on screen, as Back or a link would. */
export function moveUrlTo(search: string) {
  act(() => {
    router.search = search;
    urlListeners.forEach((listener) => listener());
  });
}

/** Opens another page, as a link in a layout that stays on screen would. */
export function moveUrlToPage(pathname: string) {
  act(() => {
    router.pathname = pathname;
    urlListeners.forEach((listener) => listener());
  });
}

vi.mock("next/navigation", () => ({
  useSearchParams: () =>
    new URLSearchParams(
      useSyncExternalStore(subscribeToUrl, () => router.search),
    ),
}));
vi.mock("@/i18n/navigation", () => ({
  usePathname: () =>
    useSyncExternalStore(subscribeToUrl, () => router.pathname),
  useRouter: () => ({ push: router.push, replace: router.replace }),
}));

// Counted as pushes and replaces too, since both add the same history entry.
vi.mock("@/utils/browser/address-params", () => ({
  writeAddressParams: (params: URLSearchParams, mode: "push" | "replace") => {
    const queryString = params.toString();
    const url = `${router.pathname}${queryString && `?${queryString}`}`;

    router.written(url);
    router[mode](url);
  },
}));

export function searchBarShell(children: ReactNode) {
  return (
    <SidebarProvider>
      <CameraScannerProvider>{children}</CameraScannerProvider>
    </SidebarProvider>
  );
}
