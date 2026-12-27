import { router, searchBarShell } from "@/test/harness/search-bar-harness";
import { Suspense } from "react";
import { act, screen, within } from "@testing-library/react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import ProductSearchBar from "@/components/custom/search/product/product-search-bar";
import ProductSearchBarStandIn from "@/components/custom/search/product/product-search-bar-stand-in";
import { productSearchDraft } from "@/components/custom/search/search-draft-store";
import { providers } from "@/test/render";

let isPrerendering = false;

/** Next leaves the fallback in a prebuilt page's HTML by throwing where the address is read. */
function ClientOnlySearchBar() {
  if (isPrerendering) throw new Error("The address is not known yet");

  return <ProductSearchBar placeholder="Page" />;
}

const Providers = providers({});

function Page() {
  return (
    <Providers>
      {searchBarShell(
        <main>
          <Suspense fallback={<ProductSearchBarStandIn placeholder="Page" />}>
            <ClientOnlySearchBar />
          </Suspense>
        </main>,
      )}
    </Providers>
  );
}

describe("the search field a prebuilt page shows first", () => {
  let container: HTMLElement;
  let root: Root | undefined;

  beforeEach(() => {
    router.pathname = "/";
    router.search = "";
    isPrerendering = true;
    container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(<Page />);
    isPrerendering = false;
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
      productSearchDraft.clear();
    });
    container.remove();
  });

  async function startScripts() {
    await act(async () => {
      root = hydrateRoot(container, <Page />, {
        onRecoverableError: () => undefined,
      });
    });
  }

  function earlyField() {
    return within(container).getByRole<HTMLInputElement>("searchbox");
  }

  it("hands its text and focus to the field that replaces it", async () => {
    const early = earlyField();
    early.focus();
    early.value = "kruh";

    await startScripts();

    const field = screen.getByRole("textbox");
    expect(field).not.toBe(early);
    expect(field).toHaveValue("kruh");
    expect(field).toHaveFocus();
  });

  it("keeps the field typed in last over an older text elsewhere", async () => {
    const other = document.body.appendChild(document.createElement("div"));
    other.setAttribute("data-search-stand-in", "");
    other.innerHTML = '<input value="sir">';
    container.before(other);
    const early = earlyField();
    early.focus();
    early.value = "kruh";

    await startScripts();
    other.remove();

    expect(screen.getByRole("textbox")).toHaveValue("kruh");
  });

  it("does not take focus that was elsewhere", async () => {
    await startScripts();

    expect(screen.getByRole("textbox")).not.toHaveFocus();
  });

  it("is a form the browser can send to the products page by itself", () => {
    const early = earlyField();

    // A disabled submit button would stop Enter as well.
    expect(screen.getByRole("button", { name: "Pretraži" })).toBeEnabled();
    expect(early.form).toHaveAttribute("action", "/products");
    expect(early).toHaveAttribute("name", "q");
  });
});
