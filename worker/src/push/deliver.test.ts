import { createECDH, randomBytes } from "node:crypto";

import { describe, expect, it, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";

import { deliverWith, type IDevice } from "./deliver.js";

const browser = createECDH("prime256v1");
browser.generateKeys();

const DEVICE: IDevice = {
  id: "device-1",
  userId: "ana",
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  p256dh: browser.getPublicKey("base64url"),
  auth: randomBytes(16).toString("base64url"),
  locale: "hr",
};

const KEYS = {
  ...generateVAPIDKeys(),
  subject: "https://pingai.example",
};

function answering(respond: () => Promise<Response>) {
  const request = vi.fn<typeof fetch>(respond);
  return { request, deliver: deliverWith(KEYS, request) };
}

describe("deliverWith", () => {
  it("sends the message encrypted, for six hours, and follows no redirect", async () => {
    const { request, deliver } = answering(
      async () => new Response(null, { status: 201 }),
    );

    expect(await deliver(DEVICE, "Maslac Dukat 250 g")).toBe("delivered");

    const [address, init] = request.mock.calls[0]!;
    expect(address).toBe(DEVICE.endpoint);
    expect(init).toMatchObject({
      redirect: "manual",
      headers: {
        TTL: "21600",
        Urgency: "high",
        Topic: "pingai-daily",
        Authorization: expect.stringMatching(/^vapid t=/),
      },
    });
    expect(Buffer.from(init!.body as Uint8Array).includes("Maslac")).toBe(
      false,
    );
  });

  it.each([
    [410, "gone"],
    [404, "gone"],
    [429, "busy"],
    [503, "unavailable"],
    [403, "refused"],
    [400, "refused"],
    [302, "refused"],
  ])("reads %i as %s", async (status, outcome) => {
    const { deliver } = answering(async () => new Response(null, { status }));

    expect(await deliver(DEVICE, "{}")).toBe(outcome);
  });

  it("counts a key that is no real key against that device only", async () => {
    const { request, deliver } = answering(async () => new Response());
    const p256dh = Buffer.alloc(65, 1).toString("base64url");

    expect(await deliver({ ...DEVICE, p256dh }, "{}")).toBe("unavailable");
    expect(request).not.toHaveBeenCalled();
  });

  it("counts a message as delivered when only the answer's text breaks off", async () => {
    const broken = new ReadableStream({
      start: (controller) => controller.error(new TypeError("reset")),
    });
    const { deliver } = answering(
      async () => new Response(broken, { status: 201 }),
    );

    expect(await deliver(DEVICE, "{}")).toBe("delivered");
  });

  it("reads a lost connection as the service's side", async () => {
    const { deliver } = answering(() => Promise.reject(new TypeError("reset")));

    expect(await deliver(DEVICE, "{}")).toBe("unavailable");
  });
});
