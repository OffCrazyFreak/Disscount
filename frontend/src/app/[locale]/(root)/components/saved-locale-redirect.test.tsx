import { afterEach, describe, expect, it, vi } from "vitest";

import SavedLocaleRedirect from "@/app/[locale]/(root)/components/saved-locale-redirect";
import { LOCALE_COOKIE } from "@/i18n/locales";
import { renderWithProviders } from "@/test/render";

const replace = vi.hoisted(() => vi.fn());

vi.mock("@/i18n/navigation", () => ({ useRouter: () => ({ replace }) }));

function saveLocale(locale: string) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/`;
}

describe("SavedLocaleRedirect", () => {
  afterEach(() => {
    document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0`;
    replace.mockClear();
  });

  it("opens the stored Croatian landing page in the saved language", () => {
    saveLocale("en");

    renderWithProviders(<SavedLocaleRedirect />);

    expect(replace).toHaveBeenCalledWith("/", { locale: "en" });
  });

  it("keeps the query that opens a modal", () => {
    saveLocale("en");
    window.history.replaceState(null, "", "/?modal=email-changed");

    renderWithProviders(<SavedLocaleRedirect />);

    window.history.replaceState(null, "", "/");
    expect(replace).toHaveBeenCalledWith("/?modal=email-changed", {
      locale: "en",
    });
  });

  it("ignores a cookie with broken encoding", () => {
    saveLocale("%E0");

    renderWithProviders(<SavedLocaleRedirect />);

    expect(replace).not.toHaveBeenCalled();
  });

  it.each([
    ["Croatian is saved", "hr", "hr"],
    ["the page is already in another language", "en", "de"],
  ] as const)("stays put when %s", (_, saved, pageLocale) => {
    saveLocale(saved);

    renderWithProviders(<SavedLocaleRedirect />, { locale: pageLocale });

    expect(replace).not.toHaveBeenCalled();
  });
});
