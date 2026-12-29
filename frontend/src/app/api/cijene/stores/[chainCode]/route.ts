import { z } from "zod";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { listStoresResponseSchema } from "@/lib/cijene-api/schemas";
import { fetchOwnChainStores } from "@/lib/cijene-api/server/backend/own-chains";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

// cijene.dev answers until our first import, and a dot or slash would reach another of its paths.
const chainCodeParamSchema = z.object({
  chainCode: z
    .string()
    .trim()
    .regex(/^[a-z0-9_-]{1,40}$/, "Unknown chain code format"),
});

export async function GET(
  request: Request,
  context: RouteContext<"/api/cijene/stores/[chainCode]">,
) {
  const parsed = chainCodeParamSchema.safeParse(await context.params);

  if (!parsed.success) {
    return proxyProblem("bad_request", request);
  }

  const { chainCode } = parsed.data;

  return withCijeneRoute(
    request,
    "stores for chain",
    listStoresResponseSchema,
    () => fetchOwnChainStores(chainCode),
  );
}
