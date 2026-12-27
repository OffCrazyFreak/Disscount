import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { AUTH_COOKIES } from "@/lib/auth/host-only-cookies";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALES,
} from "@/i18n/locales";
import { SAVED_PRODUCT_ID, SAVED_SEARCH_ID } from "@/lib/pwa/precached-pages";

// The pages the service worker stores under /products, which are not products.
const STORED_IDS = new Set([SAVED_PRODUCT_ID, SAVED_SEARCH_ID]);
import {
  decodeProductId,
  isWellFormedProductId,
  PRODUCT_PAGE_PATH,
} from "@/utils/links/product-id";

const intlMiddleware = createMiddleware(routing);

// Next advertises share images with the locale prefix, and preview bots may drop one behind a redirect.
const PREFIXED_SHARE_IMAGE_PATH = new RegExp(
  `^/(?:${LOCALES.join("|")})/(?:opengraph-image|twitter-image)(?:/|$)`,
);

// Pre-__Host- auth cookies; better-auth never reads or clears them, so they would linger for 30 days.
const LEGACY_AUTH_COOKIES = AUTH_COOKIES.map(
  (cookie) => `__Secure-better-auth.${cookie}`,
);

// Only the known names, so a pile of planted cookies cannot make every page answer with as many Set-Cookie lines.
function expireLegacyAuthCookies(
  request: NextRequest,
  response: NextResponse,
): NextResponse {
  for (const name of LEGACY_AUTH_COOKIES) {
    if (!request.cookies.has(name)) continue;

    response.cookies.set(name, "", {
      maxAge: 0,
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "lax",
    });
  }

  return response;
}

function hasValidEscapes(segment: string): boolean {
  try {
    decodeURIComponent(segment);
    return true;
  } catch {
    return false;
  }
}

/** Ids that can never be a product get their 404 here, without spending an upstream call on them. */
function malformedProductResponse(request: NextRequest): NextResponse | null {
  const match = PRODUCT_PAGE_PATH.exec(request.nextUrl.pathname);
  if (!match || STORED_IDS.has(match[2])) return null;

  // Next cannot route a broken percent escape at all, so it gets a bare 404.
  if (!hasValidEscapes(match[2]))
    return new NextResponse(null, { status: 404 });
  if (isWellFormedProductId(decodeProductId(match[2]))) return null;

  const locale = match[1] ?? DEFAULT_LOCALE;
  // Any unmatched path under the locale reaches [...rest], which renders the localised 404.
  return NextResponse.rewrite(new URL(`/${locale}/404`, request.url), {
    status: 404,
  });
}

/** The service worker stores `/` with a plain fetch, and a redirect would file another language under it. */
function isPageLoad(request: NextRequest): boolean {
  // Browsers without the header get this redirect from SavedLocaleRedirect, so only a sure page load gets it here.
  return request.headers.get("sec-fetch-mode") === "navigate";
}

function routeRequest(request: NextRequest): NextResponse {
  // The image routes read the locale from their own params, so they need nothing from next-intl.
  if (PREFIXED_SHARE_IMAGE_PATH.test(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  // Only the bare root follows a saved choice; crawlers carry no cookie, and every other URL keeps its own language.
  if (request.nextUrl.pathname === "/" && isPageLoad(request)) {
    const saved = request.cookies.get(LOCALE_COOKIE)?.value;

    if (isLocale(saved) && saved !== DEFAULT_LOCALE) {
      const url = request.nextUrl.clone();
      url.pathname = `/${saved}`;

      // A forged pair of language cookies gets past Cloudflare's rule, and a stored redirect would reach every visitor.
      return NextResponse.redirect(url, {
        headers: { "CDN-Cache-Control": "no-store" },
      });
    }
  }

  return malformedProductResponse(request) ?? intlMiddleware(request);
}

export default function proxy(request: NextRequest) {
  return expireLegacyAuthCookies(request, routeRequest(request));
}

export const config = {
  // Skips API and auth routes, Next internals, the Sentry tunnel, handlers outside [locale] and files.
  matcher: [
    "/((?!api|_next|_vercel|monitoring|health|share-target|.*\\..*).*)",
  ],
};
