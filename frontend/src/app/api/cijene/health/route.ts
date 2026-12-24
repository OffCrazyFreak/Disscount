import { healthCheckResponseSchema } from "@/lib/cijene-api/schemas";
import { fetchOwnChains } from "@/lib/cijene-api/server/backend/own-chains";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

/** Healthy while prices can be read, wherever they come from. */
export async function GET(request: Request) {
  return withCijeneRoute(
    request,
    "health",
    healthCheckResponseSchema,
    async () => {
      await fetchOwnChains();

      return { data: { status: "healthy" } };
    },
  );
}
