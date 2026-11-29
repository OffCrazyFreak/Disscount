import { auth } from "@/lib/auth";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  JSON_BODY_LIMIT,
  readBodyWithin,
  TOO_LARGE,
} from "@/lib/backend-proxy/request/request-body";
import { withTrustedClientIp } from "@/lib/client-ip/client-ip";
import { toNextJsHandler } from "better-auth/next-js";

const handler = toNextJsHandler(auth);

export function GET(request: Request) {
  return handler.GET(withTrustedClientIp(request));
}

// Every better-auth endpoint takes a small JSON body, so the proxy's JSON cap holds here too.
export async function POST(request: Request) {
  let body;
  try {
    body = await readBodyWithin(request, JSON_BODY_LIMIT, request.signal);
  } catch {
    return proxyProblem("bad_request", request);
  }

  if (body === TOO_LARGE) return proxyProblem("payload_too_large", request);

  return handler.POST(withTrustedClientIp(request, body ?? null));
}
