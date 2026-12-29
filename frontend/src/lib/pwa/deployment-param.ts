import type {
  RouteMatchCallback,
  RuntimeCaching,
  SerwistPlugin,
} from "serwist";

// Next appends ?dpl=<deploymentId> to asset URLs once deploymentId is set.
const DEPLOYMENT_PARAM = "dpl";

export const DEPLOYMENT_PARAM_PATTERN = new RegExp(`^${DEPLOYMENT_PARAM}$`);

function withoutDeploymentParam(url: URL): string {
  const copy = new URL(url.href);
  copy.searchParams.delete(DEPLOYMENT_PARAM);
  return copy.href;
}

/** defaultCache's rules end in `$`, so `chunk.js?dpl=...` would miss them; cross-origin must match from the start. */
function matchIgnoringDeploymentParam(pattern: RegExp): RouteMatchCallback {
  return ({ url, sameOrigin }) => {
    const match = pattern.exec(withoutDeploymentParam(url));
    if (!match || (!sameOrigin && match.index !== 0)) return false;

    return match.slice(1);
  };
}

export function ignoreDeploymentParam(
  rules: RuntimeCaching[],
): RuntimeCaching[] {
  return rules.map((rule) =>
    rule.matcher instanceof RegExp
      ? { ...rule, matcher: matchIgnoringDeploymentParam(rule.matcher) }
      : rule,
  );
}

/** Asks for the build's files by the address pages use, so the browser reuses those it already downloaded. */
export function askWithDeploymentParam(deploymentId: string): SerwistPlugin {
  return {
    requestWillFetch: async ({ request }) => {
      const url = new URL(request.url);
      if (!deploymentId || !url.pathname.startsWith("/_next/static/")) {
        return request;
      }

      url.searchParams.set(DEPLOYMENT_PARAM, deploymentId);
      return new Request(url, request);
    },
  };
}
