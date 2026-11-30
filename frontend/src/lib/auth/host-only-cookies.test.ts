import { describe, expect, it } from "vitest";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

import {
  AUTH_COOKIES,
  hostOnlyAuthCookies,
} from "@/lib/auth/host-only-cookies";

function authAt(baseURL: string) {
  return betterAuth({
    baseURL,
    secret: "test-secret-that-is-at-least-32-characters",
    database: memoryAdapter({
      user: [],
      session: [],
      account: [],
      verification: [],
    }),
    emailAndPassword: { enabled: true },
    advanced: hostOnlyAuthCookies(baseURL),
  });
}

async function signUpCookies(baseURL: string) {
  const { headers } = await authAt(baseURL).api.signUpEmail({
    body: {
      email: "cookie@example.com",
      password: "correct horse battery staple",
      name: "Test",
      rememberMe: false,
    },
    returnHeaders: true,
  });

  return headers.getSetCookie();
}

function cookieNamed(cookies: string[], name: string) {
  return cookies.find((cookie) => cookie.startsWith(`${name}=`));
}

describe("auth cookie names", () => {
  it.each(AUTH_COOKIES)("names %s __Host- on https", async (cookie) => {
    const context = await authAt("https://disscount.me").$context;

    expect(context.createAuthCookie(cookie).name).toBe(
      `__Host-better-auth.${cookie}`,
    );
  });

  it("covers the OAuth state cookie", () => {
    expect(AUTH_COOKIES).toContain("state");
  });

  it("names the session cookies __Host- on https, host-only and Secure", async () => {
    const cookies = await signUpCookies("https://disscount.me");

    for (const name of ["session_token", "dont_remember"]) {
      const cookie = cookieNamed(cookies, `__Host-better-auth.${name}`);

      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/; Path=\/(;|$)/);
      expect(cookie).toMatch(/; Secure(;|$)/);
      expect(cookie).not.toMatch(/; Domain=/i);
    }

    expect(cookies.some((cookie) => cookie.startsWith("__Secure-"))).toBe(
      false,
    );
  });

  it("expires the __Host- session cookie on sign-out", async () => {
    const auth = authAt("https://disscount.me");
    const { headers } = await auth.api.signUpEmail({
      body: {
        email: "leaver@example.com",
        password: "correct horse battery staple",
        name: "Test",
      },
      returnHeaders: true,
    });
    const token = cookieNamed(
      headers.getSetCookie(),
      "__Host-better-auth.session_token",
    );

    const signedOut = await auth.api.signOut({
      headers: new Headers({ cookie: token!.split(";")[0] }),
      returnHeaders: true,
    });
    const expired = cookieNamed(
      signedOut.headers.getSetCookie(),
      "__Host-better-auth.session_token",
    );

    expect(expired).toMatch(/; Max-Age=0(;|$)/);
    expect(expired).toMatch(/; Path=\/(;|$)/);
    expect(expired).toMatch(/; Secure(;|$)/);
    expect(expired).not.toMatch(/; Domain=/i);
  });

  it("reads the session back from the __Host- cookie", async () => {
    const auth = authAt("https://disscount.me");
    const { headers } = await auth.api.signUpEmail({
      body: {
        email: "reader@example.com",
        password: "correct horse battery staple",
        name: "Test",
      },
      returnHeaders: true,
    });
    const token = cookieNamed(
      headers.getSetCookie(),
      "__Host-better-auth.session_token",
    );

    const session = await auth.api.getSession({
      headers: new Headers({ cookie: token!.split(";")[0] }),
    });

    expect(session?.user.email).toBe("reader@example.com");
  });

  it("keeps the bare names on http localhost", async () => {
    const cookies = await signUpCookies("http://localhost:3000");

    expect(cookieNamed(cookies, "better-auth.session_token")).toBeDefined();
    expect(cookieNamed(cookies, "better-auth.dont_remember")).toBeDefined();
    expect(cookies.some((cookie) => cookie.startsWith("__"))).toBe(false);
  });
});
