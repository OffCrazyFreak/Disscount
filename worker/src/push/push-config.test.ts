import { describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";

import { loadVapidKeys } from "./push-config.js";

const { publicKey, privateKey } = generateVAPIDKeys();

const ENV = {
  VAPID_PUBLIC_KEY: publicKey,
  VAPID_PRIVATE_KEY: privateKey,
  VAPID_SUBJECT: "https://pingai.example",
};

describe("loadVapidKeys", () => {
  it("takes a pair with the site's address, and sends nothing without any key", () => {
    expect(loadVapidKeys(ENV)).toEqual({
      publicKey,
      privateKey,
      subject: "https://pingai.example",
    });
    expect(loadVapidKeys({ VAPID_PUBLIC_KEY: "" })).toBeNull();
  });

  it.each([
    ["a missing private key", { VAPID_PRIVATE_KEY: "" }],
    ["a cut off private key", { VAPID_PRIVATE_KEY: privateKey.slice(0, 20) }],
    ["a key with a stray sign", { VAPID_PRIVATE_KEY: `${privateKey}=` }],
    ["a key of another pair", generateOther()],
    ["an address that is no site", { VAPID_SUBJECT: "mailto:a@b.example" }],
  ])("fails on %s", (_, wrong) => {
    expect(() => loadVapidKeys({ ...ENV, ...wrong })).toThrow();
  });
});

function generateOther() {
  return { VAPID_PRIVATE_KEY: generateVAPIDKeys().privateKey };
}
