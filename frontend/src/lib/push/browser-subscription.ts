import {
  CAN_SHOW_PUSH_MESSAGE,
  isWorkerMessage,
} from "@/lib/push/worker-messages";

/** What the server needs to reach this browser. */
export interface IBrowserAddress {
  endpoint: string;
  p256dh: string;
  auth: string;
}

const WORKER_ANSWER_MS = 1_500;

// Not `ready`, which never settles where no service worker is registered, such as the dev server.
async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!("serviceWorker" in navigator)) return undefined;

  return navigator.serviceWorker.getRegistration();
}

/** An app kept open since before push still runs the old worker, which would show nothing. */
function canShowPush(worker: ServiceWorker): Promise<boolean> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => resolve(false), WORKER_ANSWER_MS);

    port1.onmessage = ({ data }) => {
      clearTimeout(timer);
      resolve(isWorkerMessage(data, CAN_SHOW_PUSH_MESSAGE));
    };
    worker.postMessage(CAN_SHOW_PUSH_MESSAGE, [port2]);
  });
}

function keyOf(subscription: PushSubscription): string {
  const key = subscription.options.applicationServerKey;
  if (!key) return "";

  return btoa(String.fromCharCode(...new Uint8Array(key)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

// A sign-up waits for this, or it would find the subscription that is just being ended.
let ending: Promise<void> = Promise.resolve();

// Good when last seen, but not saved since: a failure of ours says nothing against the address.
let unsavedEndpoint: string | null = null;

/** To be called once the server has the address `subscribeBrowser` gave. */
export function markBrowserSaved() {
  unsavedEndpoint = null;
}

/** Signs this browser up, or finds the sign-up it has; needs the person's permission first. */
export async function subscribeBrowser(
  publicKey: string,
  { isKnown }: { isKnown: boolean },
): Promise<IBrowserAddress> {
  await ending.catch(() => undefined);
  const current = await registration();
  let subscription = (await current?.pushManager?.getSubscription()) ?? null;
  if (subscription && isKnown) unsavedEndpoint = subscription.endpoint;

  if (!current?.active || !(await canShowPush(current.active))) {
    throw new Error("No service worker here can show a push");
  }

  const isTrusted = isKnown || subscription?.endpoint === unsavedEndpoint;

  // Nothing may arrive at an address the server forgot, as push services give some up, or at one made with another key.
  if (subscription && (!isTrusted || keyOf(subscription) !== publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
    // Another account may have signed in here directly, so its predecessor's messages must go.
    if (!isTrusted) await closeShownMessages(current).catch(() => undefined);
  }

  subscription ??= await current.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  const { endpoint, keys } = subscription.toJSON();
  unsavedEndpoint = endpoint!;

  return { endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth! };
}

/** Whether this browser is signed up. */
export async function isBrowserSubscribed(): Promise<boolean> {
  const current = await registration();

  return !!(await current?.pushManager?.getSubscription());
}

/** Ends the sign-up in the browser itself, which works offline too, and clears what still waits to be read. */
export function unsubscribeBrowser(): Promise<void> {
  ending = endSubscription();

  return ending;
}

async function endSubscription() {
  const current = await registration();

  try {
    const subscription = await current?.pushManager?.getSubscription();
    await subscription?.unsubscribe();
  } finally {
    // Last, so a message that arrives meanwhile goes too.
    await closeShownMessages(current);
  }
}

export async function closeShownMessages(current?: ServiceWorkerRegistration) {
  const active = current ?? (await registration());
  const shown = await active?.getNotifications?.();
  shown?.forEach((notification) => notification.close());
}

/** The tags of the messages the device still shows; a tapped or swiped one is gone. */
export async function shownMessageTags(): Promise<string[]> {
  const current = await registration();
  const shown = (await current?.getNotifications?.()) ?? [];

  return shown.map(({ tag }) => tag);
}

export async function showOnThisDevice(
  title: string,
  options: NotificationOptions,
) {
  const current = await registration();
  await current?.showNotification(title, options);
}
