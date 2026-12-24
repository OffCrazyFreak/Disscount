import {
  type OfflineManifest,
  PRICES_FORM,
  offlineManifestSchema,
} from "@/lib/offline/prices/files/manifest";
import { clientEnv } from "@/lib/env";

function addressOf(file: string): string {
  return `${clientEnv.NEXT_PUBLIC_PRICE_API_URL}/v1/offline/${file}`;
}

// Long enough for the largest file at 0.3 Mbit/s; a stalled one would keep later downloads and deleting waiting.
const GIVE_UP_AFTER_MS = 3 * 60 * 1000;

/** Switched off on the way, or given up as stalled. */
export function isStopped(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

const running = new Set<AbortController>();

/** Ends every download of this tab at once. */
export function stopDownloads() {
  for (const controller of running) controller.abort();
}

async function fetchWhole<T>(
  file: string,
  cache: RequestCache,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GIVE_UP_AFTER_MS);

  running.add(controller);

  try {
    return await read(
      await fetch(addressOf(file), { cache, signal: controller.signal }),
    );
  } finally {
    clearTimeout(timer);
    running.delete(controller);
  }
}

/** Null while the server has none in the form this version reads. */
export function fetchManifest(): Promise<OfflineManifest | null> {
  return fetchWhole(
    `manifest-${PRICES_FORM}.json`,
    "no-cache",
    async (response) => {
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`offline list ${response.status}`);

      const parsed = offlineManifestSchema.safeParse(await response.json());

      return parsed.success ? parsed.data : null;
    },
  );
}

/** A file is named by the hash of its content, so a damaged one is noticed and never kept. */
export async function nameOf(
  content: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", content);

  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .slice(0, 22);
}

export async function fetchPriceFile(
  name: string,
): Promise<Uint8Array<ArrayBuffer>> {
  // Kept in our own database, so the browser's cache need not hold it a second time.
  const content = await fetchWhole(name, "no-store", async (response) => {
    if (!response.ok) throw new Error(`offline file ${response.status}`);

    return new Uint8Array(await response.arrayBuffer());
  });

  if ((await nameOf(content)) !== name) {
    throw new Error("offline file damaged on the way");
  }

  return content;
}

/** What turns the file this phone holds into the new one, null when the server has no such change. */
export function fetchChange(
  from: string,
  to: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  return fetchWhole(`${to}.${from}`, "no-store", async (response) =>
    response.ok ? new Uint8Array(await response.arrayBuffer()) : null,
  );
}
