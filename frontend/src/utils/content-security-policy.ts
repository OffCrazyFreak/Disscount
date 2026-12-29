// Sentry posts through the same-origin /monitoring tunnel, and Google and Facebook sign-in are redirects.
const SCRIPT_ORIGINS = ["https://cloud.umami.is"];

// Our photos, Open * Facts and Open Icecat candidates not yet rendered (and their crop originals), and Google avatars.
const IMAGE_ORIGINS = [
  "https://*.pingai.eu",
  // Until the move from disscount.me is finished, dev and old records may still point at the old image host.
  "https://*.disscount.me",
  "https://images.openfoodfacts.org",
  "https://images.openbeautyfacts.org",
  "https://images.openproductsfacts.org",
  "https://images.openpetfoodfacts.org",
  "https://images.icecat.biz",
  "https://*.googleusercontent.com",
];

// The service worker re-fetches cross-origin GETs under this policy, so image and script hosts need connect-src too.
const CONNECT_ORIGINS = [
  ...IMAGE_ORIGINS,
  ...SCRIPT_ORIGINS,
  "https://gateway.umami.is",
  "https://tiles.openfreemap.org",
];

/** Next 16 can drop 'unsafe-inline' only with a per-request nonce, which would make every page dynamic. */
export function buildContentSecurityPolicy(isDevelopment: boolean): string {
  const scriptSources = [
    "'self'",
    "'unsafe-inline'",
    // React's development build uses eval for stack traces and Fast Refresh.
    ...(isDevelopment ? ["'unsafe-eval'"] : []),
    // The barcode-detector polyfill compiles its zxing WebAssembly module in the page.
    "'wasm-unsafe-eval'",
    "blob:",
    ...SCRIPT_ORIGINS,
  ];

  const connectSources = [
    "'self'",
    ...CONNECT_ORIGINS,
    // Hot reload talks to the dev server over a WebSocket, and prices may come straight from a local backend.
    ...(isDevelopment ? ["ws:", "wss:", "http://localhost:8080"] : []),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${IMAGE_ORIGINS.join(" ")}`,
    "font-src 'self' data:",
    `connect-src ${connectSources.join(" ")}`,
    "frame-src 'none'",
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // next dev serves plain http, which an upgrade would point at a port with no TLS.
    ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Swagger UI loads only its own files and the API description, but styles its widgets inline. */
export function buildDocsContentSecurityPolicy(): string {
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
}
