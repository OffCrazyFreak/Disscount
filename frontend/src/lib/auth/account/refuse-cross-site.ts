import "server-only";

import { NextResponse } from "next/server";

import { isCsrfSafe } from "@/lib/backend-proxy/request/request-guards";
import { appUrl } from "@/lib/env";

// auth.api calls in process skip better-auth's own origin check, so our account routes apply the proxy's rule.
export function refuseCrossSite(request: Request): NextResponse | null {
  if (isCsrfSafe(request, appUrl())) return null;

  return NextResponse.json({ error: "csrf_rejected" }, { status: 403 });
}
