import { z } from "zod";

import type { AppLocale } from "@/i18n/locales";
import { ACCOUNT_ROUTE_HEADERS } from "@/lib/backend-proxy/contract/client-headers";

const unsubscribedSchema = z.object({ undoToken: z.string().nullable() });

export class InvalidLinkError extends Error {
  override name = "InvalidLinkError";
}

async function post(address: string, init: RequestInit): Promise<Response> {
  const response = await fetch(address, { method: "POST", ...init });
  if (response.status === 400) throw new InvalidLinkError();
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);

  return response;
}

/** Answers with what takes it back, or null when the email was off already. */
export async function unsubscribeByLink(
  token: string,
  locale: AppLocale,
): Promise<string | null> {
  const query = new URLSearchParams({ token, lang: locale });
  const response = await post(`/api/weekly-email/unsubscribe?${query}`, {});

  return unsubscribedSchema.parse(await response.json()).undoToken;
}

export async function takeBackUnsubscribe(token: string, locale: AppLocale) {
  await post("/api/weekly-email/resubscribe", {
    headers: { ...ACCOUNT_ROUTE_HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify({ token, locale }),
  });
}
