import { describe, expect, it } from "vitest";

import { readPushContent } from "@/lib/push/push-content";

const ORIGIN = "https://pingai.eu";

function payloadWith(notification: unknown): string {
  return JSON.stringify({ web_push: 8030, notification });
}

describe("readPushContent", () => {
  it("shows what the server wrote", () => {
    const payload = payloadWith({
      title: "Butter 250 g",
      body: "Konzum 2.19 €, usually 2.89 €",
      lang: "en",
      tag: "2026-12-24",
      navigate: "https://pingai.eu/en?bell=push",
    });

    expect(readPushContent(payload, ORIGIN)).toEqual({
      title: "Butter 250 g",
      options: {
        body: "Konzum 2.19 €, usually 2.89 €",
        lang: "en",
        tag: "2026-12-24",
      },
      address: "https://pingai.eu/en?bell=push",
    });
  });

  it.each([
    ["nothing", undefined],
    ["text that is not JSON", "hello"],
    ["JSON without a message", "null"],
    ["a message with the wrong types", payloadWith({ title: 5, body: [] })],
  ])("still has a message to show for %s", (_, payload) => {
    expect(readPushContent(payload, ORIGIN)).toMatchObject({
      title: "PingAI",
      address: "https://pingai.eu/?bell=push",
    });
  });

  it.each(["https://example.com/", "javascript:alert(1)", "/en"])(
    "never opens %s",
    (navigate) => {
      const payload = payloadWith({ title: "Butter", navigate });

      expect(readPushContent(payload, ORIGIN).address).toBe(
        "https://pingai.eu/?bell=push",
      );
    },
  );
});
