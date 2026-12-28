import { expect, it } from "vitest";

import { readSearchAddresses } from "./search-addresses.js";

const SETTINGS = {
  NEXT_PUBLIC_PRICE_API_URL: "https://api.example/",
  NEXT_PUBLIC_APP_URL: "https://app.example/",
};

it("reads both addresses without a closing slash", () => {
  expect(readSearchAddresses(SETTINGS)).toEqual({
    priceApi: "https://api.example",
    site: "https://app.example",
  });
});

it.each([
  { NEXT_PUBLIC_PRICE_API_URL: "" },
  { NEXT_PUBLIC_APP_URL: "app.example" },
])("gives none for %o", (wrong) => {
  expect(readSearchAddresses({ ...SETTINGS, ...wrong })).toBeNull();
});
