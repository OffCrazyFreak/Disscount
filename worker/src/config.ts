import { z } from "zod";

import type { ISearchAddresses } from "./search/prepare/prepare-searches.js";

const storageSchema = z.object({
  endpoint: z.url(),
  bucket: z.string().min(1),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
});

export type StorageConfig = z.infer<typeof storageSchema>;

export interface IConfig {
  // Null turns the worker off, so dev and the image smoke test run without a bucket.
  storage: StorageConfig | null;
  // A free Gemini project's key for checking new products' types; null leaves them with our model's guess.
  geminiKey: string | null;
  // Optional: without it, store pins skip Geoapify and fall back to Nominatim.
  geoapifyApiKey: string | null;
  // Null leaves likely searches to be answered when somebody asks them.
  searchAddresses: ISearchAddresses | null;
}

// The web app's own two settings, so the worker asks exactly where browsers do.
function readSearchAddresses(env: NodeJS.ProcessEnv): ISearchAddresses | null {
  const priceApi = env.NEXT_PUBLIC_PRICE_API_URL?.trim();
  const site = env.NEXT_PUBLIC_APP_URL?.trim();

  return priceApi && site ? { priceApi, site: new URL(site).origin } : null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): IConfig {
  const raw = {
    endpoint: env.PRICES_R2_ENDPOINT || undefined,
    bucket: env.PRICES_R2_BUCKET || undefined,
    accessKeyId: env.PRICES_R2_ACCESS_KEY_ID || undefined,
    secretAccessKey: env.PRICES_R2_SECRET_ACCESS_KEY || undefined,
  };

  const anySet = Object.values(raw).some((value) => value !== undefined);

  return {
    storage: anySet ? storageSchema.parse(raw) : null,
    geminiKey: env.GEMINI_API_KEY?.trim() || null,
    geoapifyApiKey: env.GEOAPIFY_API_KEY || null,
    searchAddresses: readSearchAddresses(env),
  };
}
