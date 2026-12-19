import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { getStoreHours } from "@/lib/store-hours/get-store-hours";
import { createApiResponse } from "@/lib/cijene-api/utils/response-utils";
import { refuseOverCijeneLimit } from "@/lib/cijene-api/utils/with-cijene-route";

// Reads the database, so it must never be prerendered at build.
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const refusal = await refuseOverCijeneLimit(request);
  if (refusal) return refusal;

  try {
    const hours = await getStoreHours();

    return createApiResponse(hours, {
      // An empty or half-imported set would stick for an hour in every browser.
      cacheControl: hours.complete
        ? "public, max-age=3600, stale-while-revalidate=86400"
        : "private, no-store",
    });
  } catch (error) {
    console.error("[store-hours] failed", error);

    return proxyProblem("upstream_unavailable", request);
  }
}
