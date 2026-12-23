import { NextRequest } from "next/server";
import { z } from "zod";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { upstreamStorePricesResponseSchema } from "@/lib/cijene-api/schemas";
import {
  fetchOwnStorePrices,
  MAX_SMALL_ANSWER_KEYS,
} from "@/lib/cijene-api/server/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

// Our archives have no coordinates; a lone `d`, which older app versions still send, is ignored as upstream does.
const NOT_SERVED = ["address", "lat", "lon"];

// The app asks for one product here; a long list would put a country-wide answer in one response.
const paramsSchema = z.object({
  eans: z
    .string()
    .min(1)
    .refine((eans) => eans.split(",").length <= MAX_SMALL_ANSWER_KEYS),
  chains: z.string().optional(),
  city: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const parsed = paramsSchema.safeParse({
    eans: searchParams.get("eans")?.trim() || undefined,
    chains: searchParams.get("chains")?.trim() || undefined,
    city: searchParams.get("city")?.trim() || undefined,
  });

  if (!parsed.success || NOT_SERVED.some((name) => searchParams.has(name))) {
    return proxyProblem("bad_request", request);
  }

  return withCijeneRoute(
    request,
    "prices",
    upstreamStorePricesResponseSchema,
    () => fetchOwnStorePrices(parsed.data),
  );
}
