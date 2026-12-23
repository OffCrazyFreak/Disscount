import { z } from "zod";

import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  readJsonBody,
  TOO_LARGE,
} from "@/lib/backend-proxy/request/request-body";
import {
  answerCijeneRoute,
  refuseOverCijeneLimit,
} from "@/lib/cijene-api/utils/with-cijene-route";
import { roundPosition } from "@/utils/geo/round-position";

/** A POST route whose body carries the shopper's position, which goes on rounded and is never logged or stored. */
export async function withPositionRoute<
  TBody extends { lat: number; lon: number },
>(
  request: Request,
  resource: string,
  bodySchema: z.ZodType<TBody>,
  responseSchema: z.ZodType,
  fetcher: (body: TBody) => Promise<unknown>,
) {
  // Counted before the body is read, so refused and unreadable bodies spend the visitor's budget too.
  const refusal = await refuseOverCijeneLimit(request);
  if (refusal) return refusal;

  // Unreadable JSON reads as null, which no body schema accepts.
  const json = await readJsonBody(request).catch(() => null);
  if (json === TOO_LARGE) return proxyProblem("payload_too_large", request);

  const parsed = bodySchema.safeParse(json);

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const body = parsed.data;
  const rounded = {
    ...body,
    lat: roundPosition(body.lat),
    lon: roundPosition(body.lon),
  };

  const response = await answerCijeneRoute(
    request,
    resource,
    responseSchema,
    async () => ({ data: await fetcher(rounded) }),
  );

  // The answer reveals where the shopper is, so no cache may keep it, the browser's included.
  if (response.ok) response.headers.set("cache-control", "no-store");

  return response;
}
