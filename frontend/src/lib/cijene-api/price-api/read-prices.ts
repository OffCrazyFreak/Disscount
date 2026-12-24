import axios, { type AxiosInstance, isAxiosError } from "axios";
import type { z } from "zod";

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

interface IPriceRead {
  path: string;
  /** Sent as JSON, for what must not or cannot stand in an address. */
  body?: unknown;
  /** Turns an answer into the form our own routes send, which saved data and every screen have. */
  toOurForm?: (answer: unknown) => unknown;
}

async function ask<TSchema extends z.ZodType>(
  client: AxiosInstance,
  schema: TSchema,
  { path, body, toOurForm }: IPriceRead,
): Promise<z.output<TSchema>> {
  const { data } =
    body === undefined ? await client.get(path) : await client.post(path, body);

  return schema.parse(toOurForm ? await toOurForm(data) : data);
}

/** Our own /api/cijene routes answer when the price API cannot, or answers in a shape this version does not know. */
export async function readPrices<TSchema extends z.ZodType>(
  schema: TSchema,
  read: { priceApi: IPriceRead; ourRoute: IPriceRead },
): Promise<z.output<TSchema>> {
  if (!priceApi) return ask(cijeneRouteClient, schema, read.ourRoute);

  try {
    return await ask(priceApi, schema, read.priceApi);
  } catch (error) {
    if (isRefusal(error)) throw error;

    return ask(cijeneRouteClient, schema, read.ourRoute);
  }
}
