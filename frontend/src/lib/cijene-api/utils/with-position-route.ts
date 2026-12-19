import { z } from "zod";

import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";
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
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const body = parsed.data;
  const rounded = {
    ...body,
    lat: roundPosition(body.lat),
    lon: roundPosition(body.lon),
  };

  const response = await withCijeneRoute(
    request,
    resource,
    responseSchema,
    async () => ({ data: await fetcher(rounded) }),
  );

  // The answer reveals where the shopper is, so no cache may keep it, the browser's included.
  if (response.ok) response.headers.set("cache-control", "no-store");

  return response;
}
