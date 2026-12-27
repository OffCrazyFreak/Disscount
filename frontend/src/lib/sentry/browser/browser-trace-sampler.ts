import type { BrowserOptions } from "@sentry/nextjs";

import {
  DEFAULT_TRACE_RATE,
  PRODUCT_PAGE_TRACE_RATE,
} from "@/lib/sentry/trace-rates";
import { PRODUCT_PAGE_PATH } from "@/utils/links/product-id";

type TracesSampler = NonNullable<BrowserOptions["tracesSampler"]>;

/** Sentry loads later than the page, when an in-app move may have changed the address. */
function openedPath() {
  const [opened] = performance.getEntriesByType("navigation");

  return new URL(opened?.name ?? window.location.href).pathname;
}

/** An opened product page keeps the server's 1%, which it can no longer inherit once its HTML is a shared copy. */
export function sampleBrowserTrace({
  attributes,
  inheritOrSampleWith,
}: Parameters<TracesSampler>[0]): ReturnType<TracesSampler> {
  if (process.env.NODE_ENV !== "production") return inheritOrSampleWith(1);

  const isOpenedProductPage =
    attributes?.["sentry.op"] === "pageload" &&
    PRODUCT_PAGE_PATH.test(openedPath());

  return inheritOrSampleWith(
    isOpenedProductPage ? PRODUCT_PAGE_TRACE_RATE : DEFAULT_TRACE_RATE,
  );
}
