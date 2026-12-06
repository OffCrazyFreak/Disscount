import type { BetterAuthOptions } from "better-auth";

type AuthCookieOptions = Pick<
  NonNullable<BetterAuthOptions["advanced"]>,
  "useSecureCookies" | "defaultCookieAttributes" | "cookies"
>;

// Every cookie better-auth can set with today's options or a likely next one, so none falls back to a __Secure- name.
export const AUTH_COOKIES = [
  "session_token",
  "session_data",
  "account_data",
  "dont_remember",
  "state",
  "oauth_state",
] as const;

/** On https, names the auth cookies `__Host-better-auth.<name>`, which a sibling subdomain cannot set or overwrite. */
export function hostOnlyAuthCookies(baseURL: string): AuthCookieOptions {
  // Safari refuses prefixed cookies on http://localhost, so local development keeps the bare names.
  if (!baseURL.startsWith("https://")) return {};

  return {
    // Otherwise better-auth prepends __Secure- to the custom names below (better-auth issue #11061).
    useSecureCookies: false,

    // Turning the option off also drops Secure, which any cookie missing from the list still needs.
    defaultCookieAttributes: { secure: true },

    cookies: Object.fromEntries(
      AUTH_COOKIES.map((cookie) => [
        cookie,
        { name: `__Host-better-auth.${cookie}` },
      ]),
    ),
  };
}
