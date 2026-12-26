import { chainStatsResponseSchema } from "@/lib/cijene-api/schemas";
import { fetchOwnChainStats } from "@/lib/cijene-api/server/backend/own-chains";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

export async function GET(request: Request) {
  return withCijeneRoute(
    request,
    "chain stats",
    chainStatsResponseSchema,
    fetchOwnChainStats,
  );
}
