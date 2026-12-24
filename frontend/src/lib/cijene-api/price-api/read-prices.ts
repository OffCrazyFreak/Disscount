import axios, { type AxiosInstance, isAxiosError } from "axios";

import { pageLanguageHeaders } from "@/lib/api/page-language-headers";
import cijeneRouteClient from "@/lib/cijene-api/route-client";
import { clientEnv } from "@/lib/env";

// Longer than the 8 s a price read may wait for its turn in the backend.
const TIMEOUT_MS = 15_000;

function createPriceApiClient(baseURL: string): AxiosInstance {
  const client = axios.create({ baseURL, timeout: TIMEOUT_MS });

  client.interceptors.request.use((config) => {
    config.headers.set(pageLanguageHeaders());
    return config;
  });

  return client;
}

const priceApi = clientEnv.NEXT_PUBLIC_PRICE_API_URL
  ? createPriceApiClient(clientEnv.NEXT_PUBLIC_PRICE_API_URL)
  : null;

// Only the backend's own refusals can be read across origins, so a gateway error or a blocked host has no response.
function isRefusal(error: unknown): boolean {
  return (
    isAxiosError(error) &&
    error.response !== undefined &&
    error.response.status < 500
  );
}

/** Our own /api/cijene routes answer when the price API cannot, or answers in a shape this version does not know. */
export async function readPrices<T>(
  fromPriceApi: (client: AxiosInstance) => Promise<T>,
  fromOurRoutes: (client: AxiosInstance) => Promise<T>,
): Promise<T> {
  if (!priceApi) return fromOurRoutes(cijeneRouteClient);

  try {
    return await fromPriceApi(priceApi);
  } catch (error) {
    if (isRefusal(error)) throw error;

    return fromOurRoutes(cijeneRouteClient);
  }
}
