import "server-only";

import { auth } from "@/lib/auth";
import { isFreshSession } from "@/lib/auth/reauth/security-policy";
import { REAUTH_REQUIRED_PROBLEM } from "@/lib/backend-proxy/contract/proxy-contract";
import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import {
  decideIdentity,
  identityPin,
} from "@/lib/backend-proxy/request/request-guards";

/** For calls the backend proxy forwards: with no session, or another account's, the proxy answers its own 401. */
export async function refuseStaleSession(
  request: Request,
): Promise<Response | null> {
  let signedIn: Awaited<ReturnType<typeof auth.api.getSession>>;

  try {
    signedIn = await auth.api.getSession({ headers: request.headers });
  } catch {
    return proxyProblem("auth_unavailable", request);
  }

  if (!signedIn) return null;

  const identity = decideIdentity(identityPin(request), signedIn.user.id);
  if (identity.action === "refuse") return null;
  if (isFreshSession(signedIn.session.createdAt)) return null;

  return proxyProblem(REAUTH_REQUIRED_PROBLEM, request);
}
