import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";

import {
  readJsonBody,
  TOO_LARGE,
} from "@/lib/backend-proxy/request/request-body";

type ParsedBody<T> = { data: T; response?: never } | { response: NextResponse };

function refusal(error: string, status: number): { response: NextResponse } {
  return { response: NextResponse.json({ error }, { status }) };
}

// For our own account routes: an oversized body, unreadable JSON and a schema miss are separate refusals.
export async function parseAccountBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<ParsedBody<T>> {
  let body: unknown;
  try {
    body = await readJsonBody(request);
  } catch {
    return refusal("invalid_request", 400);
  }

  if (body === TOO_LARGE) return refusal("payload_too_large", 413);

  const parsed = schema.safeParse(body);
  if (!parsed.success) return refusal("invalid_input", 400);

  return { data: parsed.data };
}
