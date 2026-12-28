import { withBrowserSentry } from "@/lib/sentry/browser/browser-sentry";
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

/** Whether this build knows the price API's own address. */
export const HAS_PRICE_API = priceApi !== null;

// A blocked or hanging address would otherwise cost every read its full wait.
const PAUSE_MS = 60_000;

let pausedUntil = 0;
let hasReportedShape = false;

function pausePriceApi() {
  pausedUntil = Date.now() + PAUSE_MS;
}

// An unknown product and a busy moment answer the same anywhere, so asking again would only double the load.
export function isFinal(status: number | undefined): boolean {
  return status === 404 || status === 429;
}

// Once per page load, as one changed answer fails every read of its kind.
function reportUnknownShape(error: unknown) {
  if (isAxiosError(error) || hasReportedShape) return;

  hasReportedShape = true;
  withBrowserSentry((sentry) =>
    sentry.captureException(error, { tags: { source: "price-api" } }),
  );
}

interface IPriceRead {
  path: string;
  /** Sent as JSON, for what must not or cannot stand in an address. */
  body?: unknown;
}

interface IPriceApiRead<T> extends IPriceRead {
  /** Checks an answer and turns it into the form every screen and saved data have. */
  toOurForm: (answer: unknown) => T | Promise<T>;
}

/** Checked once, before it is converted: a second check of thousands of rows held a slow phone up. */
export function converted<TWire extends z.ZodType, T>(
  wire: TWire,
  convert: (answer: z.output<TWire>) => T,
) {
  return (answer: unknown) => convert(wire.parse(answer));
}

async function ask(
  client: AxiosInstance,
  { path, body }: IPriceRead,
): Promise<unknown> {
  const { data } =
    body === undefined ? await client.get(path) : await client.post(path, body);

  return data;
}

type PriceApiRead<T> = { answer: T } | { isUnreachable: boolean };

/** Without an answer when our own routes should give it. */
export async function askPriceApi<T>(
  read: IPriceApiRead<T>,
): Promise<PriceApiRead<T>> {
  if (!priceApi || Date.now() < pausedUntil) return { isUnreachable: false };

  try {
    return { answer: await read.toOurForm(await ask(priceApi, read)) };
  } catch (error) {
    // Turning an answer into our form may ask for more, whose failure says nothing about this address.
    const isThisRead = isAxiosError(error) && error.config?.url === read.path;

    if (isThisRead && isFinal(error.response?.status)) throw error;

    reportUnknownShape(error);

    return { isUnreachable: isThisRead && !error.response };
  }
}

/** Our route answering proves that the connection works and only the price API's address does not. */
export async function askInsteadOfPriceApi<TSchema extends z.ZodType>(
  schema: TSchema,
  ourRoute: IPriceRead,
): Promise<z.output<TSchema>> {
  const answer = schema.parse(await ask(cijeneRouteClient, ourRoute));
  pausePriceApi();

  return answer;
}

/** Our own /api/cijene routes answer when the price API cannot, or answers in a shape this version does not know. */
export async function readPrices<TSchema extends z.ZodType>(
  schema: TSchema,
  read: {
    /** Without a conversion of its own, the answer already has the schema's form. */
    priceApi: IPriceRead & Partial<IPriceApiRead<z.output<TSchema>>>;
    ourRoute: IPriceRead;
  },
): Promise<z.output<TSchema>> {
  const first = await askPriceApi({
    toOurForm: (answer) => schema.parse(answer),
    ...read.priceApi,
  });

  if ("answer" in first) return first.answer;

  return first.isUnreachable
    ? askInsteadOfPriceApi(schema, read.ourRoute)
    : schema.parse(await ask(cijeneRouteClient, read.ourRoute));
}
