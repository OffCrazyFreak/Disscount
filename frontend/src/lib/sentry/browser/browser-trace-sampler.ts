import type { BrowserOptions } from "@sentry/nextjs";

import {
  DEFAULT_TRACE_RATE,
  PRODUCT_PAGE_TRACE_RATE,
} from "@/lib/sentry/trace-rates";
import { PRODUCT_PAGE_PATH } from "@/utils/links/product-id";

type TracesSampler = NonNullable<BrowserOptions["tracesSampler"]>;

/** An opened product page keeps the server's 1%, which it can no longer inherit once its HTML is a shared copy. */
export const sampleBrowserTrace: TracesSampler = ({
  attributes,
  inheritOrSampleWith,
}) => {
  if (process.env.NODE_ENV !== "production") return inheritOrSampleWith(1);

  const isOpenedProductPage =
    attributes?.["sentry.op"] === "pageload" &&
    PRODUCT_PAGE_PATH.test(window.location.pathname);

  return inheritOrSampleWith(
    isOpenedProductPage ? PRODUCT_PAGE_TRACE_RATE : DEFAULT_TRACE_RATE,
  );
};
