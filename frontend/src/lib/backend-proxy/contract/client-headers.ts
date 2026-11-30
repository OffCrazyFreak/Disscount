import {
  CLIENT_HEADER,
  CLIENT_HEADER_VALUE,
  USER_HEADER,
} from "@/lib/backend-proxy/contract/proxy-contract";
import { getCacheIdentity } from "@/lib/offline/cache/cache-identity";

export function backendProxyHeaders(): Record<string, string> {
  return {
    [CLIENT_HEADER]: CLIENT_HEADER_VALUE,
    [USER_HEADER]: getCacheIdentity(),
  };
}

/** Our own account routes check the CSRF header too, but act as the session cookie, so they take no pin. */
export const ACCOUNT_ROUTE_HEADERS: Record<string, string> = {
  [CLIENT_HEADER]: CLIENT_HEADER_VALUE,
};
