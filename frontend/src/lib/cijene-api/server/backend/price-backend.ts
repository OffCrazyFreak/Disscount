import "server-only";

import { z } from "zod";

import { BACKEND_ORIGIN } from "@/lib/api/backend-origin";
import { CijeneApiError } from "@/lib/cijene-api/errors";

export const BACKEND_TIMEOUT_MS = 10_000;

// The same error type the hosted client throws, so withCijeneRoute and the server lookups map both alike.
export async function fromBackend(
  path: string,
  timeoutMs: number,
  body?: unknown,
) {
  let response: Response;

  try {
    response = await fetch(`${BACKEND_ORIGIN}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
      ...(body !== undefined && {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    });
  } catch {
    throw new CijeneApiError(504, "Price backend unreachable", null);
  }

  if (!response.ok) {
    const problem =
      response.status === 503 ? await response.json().catch(() => null) : null;
    throw new CijeneApiError(
      response.status,
      "Price backend refused",
      problem?.code,
    );
  }

  return response.json();
}

// A backend answer that breaks the contract is logged here, as withCijeneRoute only logs its own parse.
export function parseOrLog<TSchema extends z.ZodType>(
  schema: TSchema,
  body: unknown,
  resource: string,
): z.output<TSchema> {
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    console.error(
      `[prices] invalid ${resource} answer`,
      z.treeifyError(parsed.error),
    );
    throw parsed.error;
  }

  return parsed.data;
}

// The backend answers 503 until this environment's worker has imported a day, so the app keeps cijene.dev's prices.
export async function beforeFirstImport(
  own: () => Promise<{ data: unknown }>,
  hosted: () => Promise<{ data: unknown }>,
): Promise<{ data: unknown }> {
  try {
    return await own();
  } catch (error) {
    if (
      error instanceof CijeneApiError &&
      error.status === 503 &&
      error.response === "error.price.notImported"
    )
      return hosted();
    throw error;
  }
}
