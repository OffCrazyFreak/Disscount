import {
  type OfflineManifest,
  offlineManifestSchema,
} from "@/lib/offline/prices/files/manifest";
import { clientEnv } from "@/lib/env";

function addressOf(file: string): string {
  return `${clientEnv.NEXT_PUBLIC_PRICE_API_URL}/v1/offline/${file}`;
}

/** Null while the server has none, or has a form this version does not know until the app updates. */
export async function fetchManifest(): Promise<OfflineManifest | null> {
  const response = await fetch(addressOf("manifest.json"), {
    cache: "no-cache",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`offline list ${response.status}`);

  const parsed = offlineManifestSchema.safeParse(await response.json());

  return parsed.success ? parsed.data : null;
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
  const response = await fetch(addressOf(name), { cache: "no-store" });
  if (!response.ok) throw new Error(`offline file ${response.status}`);

  const content = new Uint8Array(await response.arrayBuffer());

  if ((await nameOf(content)) !== name) {
    throw new Error("offline file damaged on the way");
  }

  return content;
}
