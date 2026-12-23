import "server-only";

import { auth } from "@/lib/auth";
import { isFreshSession } from "@/lib/auth/reauth/security-policy";
import { REAUTH_REQUIRED_PROBLEM } from "@/lib/backend-proxy/contract/proxy-contract";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";

/** For calls the backend proxy forwards: a missing session passes, since the proxy answers that 401 itself. */
export async function refuseStaleSession(
  request: Request,
): Promise<Response | null> {
  let signedIn: Awaited<ReturnType<typeof auth.api.getSession>>;

  try {
    signedIn = await auth.api.getSession({ headers: request.headers });
  } catch {
    return proxyProblem("auth_unavailable", request);
  }

  if (!signedIn || isFreshSession(signedIn.session.createdAt)) return null;

  return proxyProblem(REAUTH_REQUIRED_PROBLEM, request);
}
