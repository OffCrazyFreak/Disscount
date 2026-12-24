import { PUSH_OPENED_MESSAGE } from "@/lib/push/push-opened-message";

/** An open page is only brought forward, because iPhones lose a navigation asked for at the same time. */
export async function openFromPush(
  clients: Clients,
  address: string,
): Promise<void> {
  const [page] = await clients.matchAll({
    type: "window",
    includeUncontrolled: true,
  });

  try {
    if (page) {
      await page.focus();
      page.postMessage(PUSH_OPENED_MESSAGE);
      return;
    }
  } catch {
    // The browser refused to bring that page forward, so a new one opens.
  }

  await clients.openWindow(address);
}
