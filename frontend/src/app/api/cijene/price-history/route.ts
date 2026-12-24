import { NextRequest } from "next/server";
import { z } from "zod";

import { PRICE_HISTORY_MAX_EANS } from "@/constants/price-history";
import { priceHistorySchema } from "@/lib/api/schemas";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { fetchOwnPriceHistory } from "@/lib/cijene-api/server/backend/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

const paramsSchema = z.object({
  eans: z
    .string()
    .trim()
    .refine((value) => {
      const count = value.split(",").filter(Boolean).length;

      return count > 0 && count <= PRICE_HISTORY_MAX_EANS;
    }),
  from: z.iso.date(),
});

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const parsed = paramsSchema.safeParse({
    eans: searchParams.get("eans") ?? "",
    from: searchParams.get("from") ?? "",
  });

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  return withCijeneRoute(request, "price history", priceHistorySchema, () =>
    fetchOwnPriceHistory(parsed.data.eans, parsed.data.from),
  );
}
