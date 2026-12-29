import { proxyProblem } from "@/lib/backend-proxy/contract/proxy-problem";
import { proxyToBackend } from "@/lib/backend-proxy/proxy-to-backend";

function isOneAdminUser([root, resource, userId]: string[]) {
  return root === "admin" && resource === "users" && userId !== undefined;
}

// Static and dynamic routes outrank this catch-all, so api/auth, api/account and api/cijene keep their own handlers.
async function handle(
  request: Request,
  { params }: RouteContext<"/api/[...path]">,
) {
  const { path } = await params;

  // Next matches routes before decoding, so /admin/%75sers/<id> lands here and would skip that route's proof.
  if (isOneAdminUser(path)) return proxyProblem("not_found", request);

  return proxyToBackend(request, path);
}

export const GET = handle;
export const HEAD = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
