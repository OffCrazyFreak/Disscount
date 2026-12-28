import { describe, expect, it } from "vitest";

import { loadConfig } from "./config.js";

const storage = {
  PRICES_R2_ENDPOINT: "https://account.eu.r2.cloudflarestorage.com",
  PRICES_R2_BUCKET: "pingai-prices",
  PRICES_R2_ACCESS_KEY_ID: "key",
  PRICES_R2_SECRET_ACCESS_KEY: "secret",
};

describe("loadConfig", () => {
  it("turns storage off when every PRICES_R2_* is blank", () => {
    expect(loadConfig({ PRICES_R2_BUCKET: "" }).storage).toBeNull();
  });

  it("reads complete storage settings", () => {
    expect(loadConfig(storage).storage?.bucket).toBe("pingai-prices");
  });

  it("reads the Geoapify key, blank meaning none", () => {
    expect(loadConfig({ GEOAPIFY_API_KEY: "key" }).geoapifyApiKey).toBe("key");
    expect(loadConfig({ GEOAPIFY_API_KEY: "" }).geoapifyApiKey).toBeNull();
  });

  it("refuses partial storage settings instead of running half configured", () => {
    expect(() => loadConfig({ ...storage, PRICES_R2_ENDPOINT: "" })).toThrow();
  });

  it("leaves the Gemini key off when it is blank", () => {
    expect(loadConfig({ GEMINI_API_KEY: "" }).geminiKey).toBeNull();
    expect(loadConfig({ GEMINI_API_KEY: "key\n" }).geminiKey).toBe("key");
  });

  it("prepares searches only with both of the web app's addresses", () => {
    const addresses = {
      NEXT_PUBLIC_PRICE_API_URL: "https://api.example",
      NEXT_PUBLIC_APP_URL: "https://app.example/",
    };

    expect(loadConfig(addresses).searchAddresses).toEqual({
      priceApi: "https://api.example",
      site: "https://app.example",
    });
    expect(
      loadConfig({ ...addresses, NEXT_PUBLIC_PRICE_API_URL: "" })
        .searchAddresses,
    ).toBeNull();
  });
});
