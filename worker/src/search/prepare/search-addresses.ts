export interface ISearchAddresses {
  priceApi: string;
  /** Cloudflare keeps one copy per asking site, so the requests name ours. */
  site: string;
}

/** The web app's own two settings, so the worker asks where browsers do; null when one is missing or mistyped. */
export function readSearchAddresses(
  env: NodeJS.ProcessEnv,
): ISearchAddresses | null {
  const priceApi = env.NEXT_PUBLIC_PRICE_API_URL?.trim().replace(/\/+$/, "");
  const site = env.NEXT_PUBLIC_APP_URL?.trim();

  if (!priceApi || !site || !URL.canParse(priceApi) || !URL.canParse(site)) {
    return null;
  }

  return { priceApi, site: new URL(site).origin };
}
