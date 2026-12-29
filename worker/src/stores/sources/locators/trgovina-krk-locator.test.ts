import { afterEach, describe, expect, it, vi } from "vitest";

import { serveHtml } from "../../../../test/serve-html.js";

const { trgovinaKrkLocator } = await import("./trgovina-krk-locator.js");

const URL =
  "https://trgovina-krk.hr/wp-admin/admin-ajax.php?action=asl_load_stores&load_all=1&layout=1";

function row(title: string, city = "Malinska") {
  return {
    title,
    street: "Dubašljanska 80",
    city,
    lat: "45.122957",
    lng: "14.52831",
    phone: "+385/51/750-416",
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("trgovinaKrkLocator", () => {
  it("reads the price-list code from either title form", async () => {
    serveHtml(
      URL,
      JSON.stringify([
        row("Supermarket Malinska (111001)"),
        row("Prodavaonica 1 - 125001"),
        row("Prodavaoncia br. 234 - Prelog"),
      ]),
    );

    const stores = await trgovinaKrkLocator.fetchStores(
      new AbortController().signal,
    );

    expect(stores.map((store) => store.code)).toEqual([
      "111001",
      "125001",
      undefined,
    ]);
  });

  it("drops a code the finder gives to two premises", async () => {
    serveHtml(
      URL,
      JSON.stringify([
        row("Prodavaonica br. 24 - Lopatinec (111110)", "Lopatinec"),
        row("Supermarket Ravna Gora (111110)", "Ravna Gora"),
      ]),
    );

    const stores = await trgovinaKrkLocator.fetchStores(
      new AbortController().signal,
    );

    expect(stores.map((store) => store.code)).toEqual([undefined, undefined]);
  });
});
