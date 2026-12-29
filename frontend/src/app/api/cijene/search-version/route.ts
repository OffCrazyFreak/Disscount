import { searchVersionSchema } from "@/lib/api/schemas";
import { fetchOwnSearchVersion } from "@/lib/cijene-api/server/backend/own-prices";
import { withCijeneRoute } from "@/lib/cijene-api/utils/with-cijene-route";

export async function GET(request: Request) {
  return withCijeneRoute(
    request,
    "search version",
    searchVersionSchema,
    fetchOwnSearchVersion,
  );
}
