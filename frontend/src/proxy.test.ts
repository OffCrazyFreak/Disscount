import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import proxy from "@/proxy";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/locales";

const ORIGIN = "https://pingai.eu";

function run(path: string, cookie?: string, fetchMode?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  if (fetchMode) headers.set("sec-fetch-mode", fetchMode);

  return proxy(new NextRequest(new URL(path, ORIGIN), { headers }));
}

function rewrittenPath(response: Response): string | null {
  const target = response.headers.get("x-middleware-rewrite");

  return target ? new URL(target).pathname : null;
}

describe("proxy share images", () => {
  it.each(
    LOCALES.flatMap((locale) =>
      ["opengraph-image", "twitter-image"].map(
        (image) => `/${locale}/${image}/brand?4737ad00d3f5ad33`,
      ),
    ),
  )("serves %s without a redirect", (path) => {
    const response = run(path);

    expect(response.headers.get("x-middleware-next")).toBe("1");
    expect(response.headers.get("location")).toBeNull();
  });

  it("still redirects a prefixed Croatian page to its bare URL", () => {
    const response = run("/hr/statistics");

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
      "/statistics",
    );
  });
});

describe("proxy product ids", () => {
  it("answers a broken percent escape with a bare 404", () => {
    const response = run("/products/%E0%A4%A");

    expect(response.status).toBe(404);
    expect(rewrittenPath(response)).toBeNull();
  });

  it.each(["/products/saved", "/products/search-saved"])(
    "lets %s through, which the service worker stores",
    (path) => {
      expect(run(path).status).toBe(200);
    },
  );

  it.each([
    ["/products/not-a-barcode", "/hr/404"],
    ["/en/products/123", "/en/404"],
    ["/de/products/abc/", "/de/404"],
  ])("rewrites the malformed id %s to %s with a 404", (path, target) => {
    const response = run(path);

    expect(response.status).toBe(404);
    expect(rewrittenPath(response)).toBe(target);
  });

  it("hands a well-formed Croatian id on to next-intl", () => {
    const response = run("/products/3850104123456");

    expect(response.status).toBe(200);
    expect(rewrittenPath(response)).toBe("/hr/products/3850104123456");
  });

  it("hands a well-formed prefixed id on to next-intl", () => {
    const response = run("/en/products/konzum:12345");

    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-next")).toBe("1");
  });
});

describe("proxy saved locale", () => {
  it("redirects the bare root to the saved language", () => {
    const response = run("/", `${LOCALE_COOKIE}=en`, "navigate");

    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location") ?? "").pathname).toBe(
      "/en",
    );
  });

  it("never lets Cloudflare store the redirect, even for a forged pair of cookies", () => {
    const response = run(
      "/",
      `${LOCALE_COOKIE}=hr; ${LOCALE_COOKIE}=en`,
      "navigate",
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("CDN-Cache-Control")).toBe("no-store");
  });

  it.each([
    ["the default language", `${LOCALE_COOKIE}=hr`],
    ["an unknown language", `${LOCALE_COOKIE}=xx`],
    ["no cookie", undefined],
  ])("keeps the bare root in place for %s", (_, cookie) => {
    const response = run("/", cookie, "navigate");

    expect(response.headers.get("location")).toBeNull();
  });

  it.each(["cors", undefined])(
    "serves the bare root in Croatian to a fetch in %s mode, like the service worker's precache",
    (mode) => {
      const response = run("/", `${LOCALE_COOKIE}=en`, mode);

      expect(response.headers.get("location")).toBeNull();
    },
  );

  it("leaves every other path in its own language", () => {
    const response = run("/statistics", `${LOCALE_COOKIE}=en`);

    expect(response.headers.get("location")).toBeNull();
  });
});

describe("proxy legacy auth cookies", () => {
  it("expires every __Secure-better-auth cookie the request carries", () => {
    const response = run(
      "/statistics",
      "__Secure-better-auth.session_token=old.sig; __Secure-better-auth.state=s; __Host-better-auth.session_token=new.sig",
    );
    const cookies = response.headers.getSetCookie();

    for (const name of ["session_token", "state"]) {
      const cookie = cookies.find((line) =>
        line.startsWith(`__Secure-better-auth.${name}=;`),
      );

      expect(cookie).toBeDefined();
      expect(cookie).toMatch(/Max-Age=0/);
      expect(cookie).toMatch(/Path=\//);
      expect(cookie).toMatch(/;\s*Secure(;|$)/i);
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=lax/i);
      expect(cookie).not.toMatch(/Domain=/i);
    }

    expect(cookies.some((line) => line.startsWith("__Host-"))).toBe(false);
  });

  it("expires them on a redirect too", () => {
    const response = run(
      "/",
      `${LOCALE_COOKIE}=en; __Secure-better-auth.session_token=old.sig`,
      "navigate",
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("set-cookie")).toMatch(
      /^__Secure-better-auth\.session_token=;/,
    );
  });

  it("leaves unknown __Secure-better-auth names alone", () => {
    const planted = Array.from(
      { length: 50 },
      (_, index) => `__Secure-better-auth.junk${index}=x`,
    ).join("; ");

    const response = run("/statistics", planted);

    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("sets no cookie when none is left over", () => {
    const response = run("/statistics", "__Host-better-auth.session_token=a");

    expect(response.headers.getSetCookie()).toEqual([]);
  });
});
