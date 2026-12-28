import {
  moveUrlTo,
  moveUrlToPage,
  router,
  searchBarShell,
} from "@/test/harness/search-bar-harness";
import type { ReactNode } from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw/http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ProductSearchBar from "@/components/custom/search/product/product-search-bar";
import SearchBar from "@/components/custom/search/search-bar";
import { productSearchDraft } from "@/components/custom/search/search-draft-store";
import { CIJENE_QUERY_KEYS } from "@/lib/cijene-api/keys";
import { server } from "@/test/msw-server";
import { renderWithProviders } from "@/test/render";

async function renderShell(children: ReactNode, queryClient?: QueryClient) {
  const view = renderWithProviders(searchBarShell(children), { queryClient });
  // The suggestions arrive just after the field, and turn it into a combobox.
  await screen.findAllByRole("combobox");

  return view;
}

function ProductBoxes() {
  return (
    <>
      <div data-testid="header">
        <ProductSearchBar placeholder="Header" submitButtonLocation="none" />
      </div>
      <div data-testid="page">
        <ProductSearchBar placeholder="Page" />
      </div>
    </>
  );
}

function field(name: string) {
  return screen.getByRole("combobox", { name });
}

function localField() {
  return screen.getByRole("searchbox", { name: "Watchlist" });
}

function pageButton() {
  return within(screen.getByTestId("page")).getByRole("button", {
    name: "Pretraži",
  });
}

describe("ProductSearchBar", () => {
  beforeEach(() => {
    router.pathname = "/products";
    router.search = "";
    router.push.mockClear();
    router.replace.mockClear();
    router.written.mockClear();
  });

  // The store outlives a test, so hand the next one an empty draft on an empty URL.
  afterEach(() => {
    vi.restoreAllMocks();
    act(() => {
      productSearchDraft.followRoute("");
      productSearchDraft.clear();
    });
  });

  it("searches what was typed in the header from the page's button", async () => {
    router.search = "q=sir";
    const user = userEvent.setup();
    await renderShell(<ProductBoxes />);

    await user.clear(field("Header"));
    await user.type(field("Header"), "kruh");

    expect(field("Page")).toHaveValue("kruh");

    await user.click(pageButton());

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/products?q=kruh");
  });

  it("asks the server for a page only from elsewhere", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockReturnValue();
    const user = userEvent.setup();
    await renderShell(<ProductBoxes />);

    await user.type(field("Header"), "kruh{Enter}");

    expect(router.written).toHaveBeenCalledExactlyOnceWith("/products?q=kruh");
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: 0,
      behavior: "instant",
    });

    moveUrlToPage("/watchlist");
    await user.clear(field("Header"));
    await user.type(field("Header"), "sir{Enter}");

    expect(router.push).toHaveBeenLastCalledWith("/products?q=sir");
    expect(router.written).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it("sends the search before its page opens, with the filters already chosen", async () => {
    const asked: URLSearchParams[] = [];
    server.use(
      http.get("*/api/cijene/products", ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return HttpResponse.json({ products: [] });
      }),
    );
    router.search = "q=sir&brand=Dukat";
    const user = userEvent.setup();
    const client = new QueryClient();
    client.setQueryData(CIJENE_QUERY_KEYS.searchVersion, "2026-12-22");
    await renderShell(<ProductBoxes />, client);

    await user.clear(field("Header"));
    await user.type(field("Header"), "kruh");
    expect(asked).toHaveLength(0);
    await user.click(pageButton());

    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0].get("q")).toBe("kruh");
    expect(asked[0].get("brand")).toBe("Dukat");
  });

  it("wakes up a button whose own field was empty", async () => {
    const user = userEvent.setup();
    await renderShell(<ProductBoxes />);

    expect(pageButton()).toBeDisabled();

    await user.type(field("Header"), "kruh");

    expect(pageButton()).toBeEnabled();
  });

  it("searches what was typed in the page from Enter in the header", async () => {
    const user = userEvent.setup();
    await renderShell(<ProductBoxes />);

    await user.type(field("Page"), "kruh");
    await user.type(field("Header"), "{Enter}");

    expect(router.push).toHaveBeenCalledExactlyOnceWith("/products?q=kruh");
  });

  it("does not search or touch the URL while typing", async () => {
    const user = userEvent.setup();
    await renderShell(<ProductBoxes />);

    await user.type(field("Header"), "kruh");

    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("fills a field that mounts after the typing, like the opened sheet", async () => {
    const user = userEvent.setup();
    const { rerender } = await renderShell(
      <ProductSearchBar placeholder="Header" submitButtonLocation="none" />,
    );

    await user.type(field("Header"), "kruh");
    rerender(
      searchBarShell(
        <>
          <ProductSearchBar placeholder="Header" submitButtonLocation="none" />
          <ProductSearchBar placeholder="Sheet" submitButtonLocation="none" />
        </>,
      ),
    );

    expect(await screen.findByRole("combobox", { name: "Sheet" })).toHaveValue(
      "kruh",
    );
  });

  describe("clearing", () => {
    function clearButton(boxId: string) {
      return within(screen.getByTestId(boxId)).getByRole("button", {
        name: "Očisti pretragu",
      });
    }

    it("clears every box from any one of them", async () => {
      const user = userEvent.setup();
      await renderShell(<ProductBoxes />);

      await user.type(field("Page"), "kruh");
      await user.click(clearButton("header"));

      expect(field("Header")).toHaveValue("");
      expect(field("Page")).toHaveValue("");
      expect(field("Header")).toHaveFocus();
      expect(router.push).not.toHaveBeenCalled();
    });

    it("drops the URL's query once, not once per box", async () => {
      router.search = "q=sir";
      const user = userEvent.setup();
      await renderShell(<ProductBoxes />);

      await user.click(clearButton("page"));

      expect(field("Header")).toHaveValue("");
      expect(router.push).toHaveBeenCalledExactlyOnceWith("/products");
    });

    it("keeps what was typed everywhere while the URL catches up", async () => {
      router.search = "q=sir";
      const user = userEvent.setup();
      await renderShell(<ProductBoxes />);

      await user.click(clearButton("header"));
      await user.keyboard("k");
      moveUrlTo("");
      await user.keyboard("r");

      expect(field("Header")).toHaveValue("kr");
      expect(field("Page")).toHaveValue("kr");
    });

    it("searches what is typed after a clear", async () => {
      router.search = "q=sir";
      const user = userEvent.setup();
      await renderShell(<ProductBoxes />);

      await user.click(clearButton("header"));
      await user.keyboard("kruh");
      await user.click(pageButton());

      expect(router.push).toHaveBeenLastCalledWith("/products?q=kruh");
    });
  });

  it("drops a draft when the URL moves to another search", async () => {
    router.search = "q=sir";
    const user = userEvent.setup();
    await renderShell(<ProductBoxes />);

    await user.type(field("Header"), "x");
    moveUrlTo("q=mlijeko");

    expect(field("Header")).toHaveValue("mlijeko");
    expect(field("Page")).toHaveValue("mlijeko");
  });

  describe("a local filter", () => {
    async function renderWithFilter() {
      router.pathname = "/watchlist";
      await renderShell(
        <>
          <ProductSearchBar placeholder="Header" submitButtonLocation="none" />
          <SearchBar
            placeholder="Watchlist"
            searchRoute="/watchlist"
            submitButtonLocation="none"
            autoSearch
          />
        </>,
      );
    }

    it("does not pick up what is typed in a product search", async () => {
      const user = userEvent.setup();
      await renderWithFilter();

      await user.type(field("Header"), "kruh");

      expect(localField()).toHaveValue("");
      expect(router.replace).not.toHaveBeenCalled();
    });

    it("does not pass its own text to a product search", async () => {
      const user = userEvent.setup();
      await renderWithFilter();

      await user.type(localField(), "cok");

      expect(field("Header")).toHaveValue("");
      expect(router.replace).toHaveBeenLastCalledWith("/watchlist?q=cok");
    });
  });
});
