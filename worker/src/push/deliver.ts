import { generateRequestDetails } from "web-push";

import type { VapidKeys } from "./push-config.js";

export interface IDevice {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  locale: string;
}

/**
 * gone: the browser gave the address up. unavailable: the push service's side, or a key we cannot use. busy: too many to this device.
 * refused: our own mistake, such as a wrong key, so it never counts against a device.
 */
export type Outcome = "delivered" | "gone" | "unavailable" | "busy" | "refused";

export type Deliver = (device: IDevice, payload: string) => Promise<Outcome>;

const HOURS_6 = 6 * 60 * 60;

const TIMEOUT_MS = 10_000;

function outcomeOf(status: number): Outcome {
  if (status >= 200 && status < 300) return "delivered";
  if (status === 404 || status === 410) return "gone";
  if (status === 429) return "busy";

  return status >= 500 ? "unavailable" : "refused";
}

/** web-push encrypts and signs; fetch sends, because the library has no limit on how long one send may take. */
export function deliverWith(
  keys: VapidKeys,
  request: typeof fetch = fetch,
): Deliver {
  function prepare({ endpoint, p256dh, auth }: IDevice, payload: string) {
    const { headers, body } = generateRequestDetails(
      { endpoint, keys: { p256dh, auth } },
      payload,
      {
        vapidDetails: keys,
        // A phone that was off this long gets nothing, because the bell has it by then.
        TTL: HOURS_6,
        // Every message shows something, so waking a sleeping phone for it is allowed.
        urgency: "high",
        // The same for every day, so a phone that was off never shows two; Apple refuses some lengths, not 12.
        topic: "pingai-daily",
      },
    );
    // fetch counts the length itself.
    const { "Content-Length": _, ...sent } = headers;

    return { sent, body };
  }

  return async function deliver(device, payload) {
    try {
      // Inside the try, because a device's key that is no real key throws, and must not stop everyone else's push.
      const { sent, body } = prepare(device, payload);
      const response = await request(device.endpoint, {
        method: "POST",
        headers: Object.fromEntries(
          Object.entries(sent).map(([name, value]) => [name, String(value)]),
        ),
        body: new Uint8Array(body!),
        // The address came from a browser, so it may not send us on to another one.
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // The answer is known by now, so an error while closing it changes nothing.
      await response.body?.cancel().catch(() => undefined);

      return outcomeOf(response.status);
    } catch {
      return "unavailable";
    }
  };
}
