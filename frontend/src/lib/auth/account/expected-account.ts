import {
  ANONYMOUS_IDENTITY,
  IDENTITY_STORAGE_KEY,
} from "@/lib/offline/cache/cache-identity";

const SIGN_IN_RETURN_KEY = "pingai-sign-in-return";
const EXPECTED_ACCOUNT_ATTRIBUTE = "data-expects-account";

/** Runs before the first paint, so CSS can hide the sign-in screen the shared HTML holds for everyone. */
export const EXPECTED_ACCOUNT_SCRIPT = `try{var i=localStorage.getItem("${IDENTITY_STORAGE_KEY}");if((i&&i!=="${ANONYMOUS_IDENTITY}")||sessionStorage.getItem("${SIGN_IN_RETURN_KEY}"))document.documentElement.setAttribute("${EXPECTED_ACCOUNT_ATTRIBUTE}","")}catch(e){}`;

/** Google and Facebook come back to a full page load, which must not open on the sign-in screen. */
export function expectSignInReturn() {
  try {
    window.sessionStorage.setItem(SIGN_IN_RETURN_KEY, "1");
  } catch {
    // Blocked storage only means the sign-in screen shows until the session check ends.
  }
}

export function isSignInReturnExpected(): boolean {
  try {
    return window.sessionStorage.getItem(SIGN_IN_RETURN_KEY) !== null;
  } catch {
    return false;
  }
}

/** Once the session is known, or the sign-in never left the page. */
export function clearAccountExpectation() {
  document.documentElement.removeAttribute(EXPECTED_ACCOUNT_ATTRIBUTE);

  try {
    window.sessionStorage.removeItem(SIGN_IN_RETURN_KEY);
  } catch {
    // Nothing was stored either.
  }
}
