import { z } from "zod";
import {
  proxyProblem,
  type ProxyProblemCode,
} from "@/lib/backend-proxy/contract/proxy-problem";
import { CijeneApiError } from "@/lib/cijene-api/errors";
import { createApiResponse } from "@/lib/cijene-api/utils/response-utils";
import { limitByIp } from "@/lib/rate-limit/limit-by-ip";

// Search, history and stores still share one upstream token's daily quota; 5 calls a second is far above browsing.
const CIJENE_RATE_LIMIT = { windowSeconds: 60, max: 300 };

/** One budget for every /api/cijene route, including the two that read our own tables and skip withCijeneRoute. */
export async function refuseOverCijeneLimit(
  request: Request,
): Promise<Response | null> {
  const retryAfter = await limitByIp(request, "/api/cijene", CIJENE_RATE_LIMIT);
  if (retryAfter === null) return null;

  const refusal = proxyProblem("too_many_requests", request);
  refusal.headers.set("Retry-After", String(retryAfter));

  return refusal;
}

/** Everything but actionable upstream errors becomes a 502, so a broken proxy is not the caller's fault. */
export async function withCijeneRoute<TSchema extends z.ZodType>(
  request: Request,
  resource: string,
  schema: TSchema,
  fetcher: () => Promise<{ data: unknown }>,
) {
  const refusal = await refuseOverCijeneLimit(request);
  if (refusal) return refusal;

  return answerCijeneRoute(request, resource, schema, fetcher);
}

/** For a route that has already counted the call with refuseOverCijeneLimit, because it reads a body first. */
export async function answerCijeneRoute<TSchema extends z.ZodType>(
  request: Request,
  resource: string,
  schema: TSchema,
  fetcher: () => Promise<{ data: unknown }>,
) {
  try {
    const response = await fetcher();
    const parsed = schema.safeParse(response.data);

    if (!parsed.success) {
      console.error(
        `[cijene] invalid ${resource} response`,
        z.treeifyError(parsed.error),
      );

      return proxyProblem("upstream_unavailable", request);
    }

    return createApiResponse(parsed.data);
  } catch (error) {
    if (error instanceof CijeneApiError && isCallerFault(error.status)) {
      return proxyProblem(callerFaultProblem(error.status), request);
    }

    return proxyProblem("upstream_unavailable", request);
  }
}

/** Our token authenticates v1, so 401 or 403 means misconfiguration; 408 is a retryable gateway failure. */
function isCallerFault(status: number): boolean {
  if (status === 401 || status === 403 || status === 408) return false;

  return status >= 400 && status < 500;
}

function callerFaultProblem(status: number): ProxyProblemCode {
  if (status === 404) return "not_found";
  if (status === 429) return "too_many_requests";

  return "bad_request";
}
