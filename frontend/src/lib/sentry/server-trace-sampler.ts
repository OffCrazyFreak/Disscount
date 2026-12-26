import type { NodeOptions } from "@sentry/nextjs";

import { PRODUCT_PAGE_PATH } from "@/utils/links/product-id";

type TracesSampler = NonNullable<NodeOptions["tracesSampler"]>;

const DEFAULT_RATE = 0.1;
// Crawlers walk over 500,000 product pages; at 10% they used up a month of Sentry's 5M free spans in five days.
const PRODUCT_PAGE_RATE = 0.01;

// Their bodies hold addresses and card names, and a recorded request keeps its body.
const PRIVATE_BODY_PATH = /^\/api\/(?:webhooks|internal)\//;

/** Inherits a decision the browser already made, so one visit is never half recorded. */
export const sampleServerTrace: TracesSampler = ({
  inheritOrSampleWith,
  normalizedRequest,
}) => {
  if (process.env.NODE_ENV !== "production") return inheritOrSampleWith(1);

  const pathname = URL.parse(normalizedRequest?.url ?? "")?.pathname;
  if (pathname && PRIVATE_BODY_PATH.test(pathname)) return 0;

  const isProductPage = !!pathname && PRODUCT_PAGE_PATH.test(pathname);

  return inheritOrSampleWith(isProductPage ? PRODUCT_PAGE_RATE : DEFAULT_RATE);
};
