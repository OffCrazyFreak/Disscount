import { removeTokenFromUrl } from "@/lib/auth/account/reset-token-storage";

const TOKEN_KEY = "pingai-unsubscribe-token";
const PAGE = /^(?:\/[a-z]{2})?\/unsubscribe\/?$/;

// For this page load, also where storage is blocked.
let openedWith: string | null = null;

/** Before Sentry and Umami start, which both record the address. */
export function moveUnsubscribeTokenOutOfUrl() {
  const token = new URLSearchParams(window.location.search).get("token");
  if (!PAGE.test(window.location.pathname) || !token) return;

  openedWith = token;
  removeTokenFromUrl();

  try {
    sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // A reload then has to start from the email again.
  }
}

/** The link just opened, or after a reload the last one opened in this tab. */
export function readUnsubscribeToken(): string | null {
  if (openedWith) return openedWith;

  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
