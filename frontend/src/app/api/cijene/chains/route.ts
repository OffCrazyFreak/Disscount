import { listChainsResponseSchema } from "@/lib/cijene-api/schemas";
import { fetchOwnChains } from "@/lib/cijene-api/server/backend/own-chains";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

export async function GET(request: Request) {
  return withCijeneRoute(
    request,
    "chains list",
    listChainsResponseSchema,
    fetchOwnChains,
  );
}
