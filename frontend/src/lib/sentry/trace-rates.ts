export const DEFAULT_TRACE_RATE = 0.1;

// Crawlers walk over 500,000 product pages; at 10% they used up a month of Sentry's 5M free spans in five days.
export const PRODUCT_PAGE_TRACE_RATE = 0.01;
