import { beforeEach, describe, expect, it } from "vitest";

import { writeAddressParams } from "@/utils/browser/address-params";

function address() {
  const { pathname, search, hash } = window.location;

  return pathname + search + hash;
}

describe("writeAddressParams", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/en/map?q=lidl#map=12/45.8/15.9");
  });

  it("keeps the language and the hash, and leaves Back an entry", () => {
    const entries = window.history.length;

    writeAddressParams(new URLSearchParams({ q: "čokolada" }), "push");

    expect(address()).toBe("/en/map?q=%C4%8Dokolada#map=12/45.8/15.9");
    expect(window.history).toHaveLength(entries + 1);
  });

  it("adds no entry for the address it already has", () => {
    const entries = window.history.length;

    writeAddressParams(new URLSearchParams({ q: "lidl" }), "push");

    expect(address()).toBe("/en/map?q=lidl#map=12/45.8/15.9");
    expect(window.history).toHaveLength(entries);
  });

  it("drops the question mark with the last param, in the same entry", () => {
    const entries = window.history.length;

    writeAddressParams(new URLSearchParams(), "replace");

    expect(address()).toBe("/en/map#map=12/45.8/15.9");
    expect(window.history).toHaveLength(entries);
  });
});
