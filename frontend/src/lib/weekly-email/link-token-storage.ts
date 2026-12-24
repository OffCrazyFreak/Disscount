import { removeTokenFromUrl } from "@/lib/auth/account/reset-token-storage";

const TOKEN_KEY = "pingai-unsubscribe-token";
const PAGE = /^(?:\/[a-z]{2})?\/unsubscribe\/?$/;

function tokenInUrl(): string | null {
  return new URLSearchParams(window.location.search).get("token");
}

/** Before Sentry.init, as with the password reset's; answers whether the token had to stay in the address. */
export function moveUnsubscribeTokenOutOfUrl(): boolean {
  const token = tokenInUrl();
  if (!PAGE.test(window.location.pathname) || !token) return false;

  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    return true;
  }

  removeTokenFromUrl();
  return false;
}

export function readUnsubscribeToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? tokenInUrl();
  } catch {
    return tokenInUrl();
  }
}
