import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { getStoreDirectory } from "@/lib/store-locations/get-store-directory";
import { createApiResponse } from "@/lib/cijene-api/utils/response-utils";
import { refuseOverCijeneLimit } from "@/lib/cijene-api/utils/with-cijene-route";

// Reads the database and upstream, so it must never be prerendered at build.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const refusal = await refuseOverCijeneLimit(request);
  if (refusal) return refusal;

  try {
    return createApiResponse(await getStoreDirectory(), {
      cacheControl: "public, max-age=3600, stale-while-revalidate=86400",
    });
  } catch (error) {
    console.error("[store-directory] failed", error);

    return proxyProblem("upstream_unavailable", request);
  }
}
