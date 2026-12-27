import { isCopiedPage } from "@/lib/edge-copies/copied-pages";

/** A copied page carries the trace of whoever it was made for, and Sentry would file every later visit under it. */
export function dropSharedTrace({
  pathname,
  search,
}: Pick<Location, "pathname" | "search">) {
  // Cloudflare copies only an address with nothing after the path.
  if (search !== "" || !isCopiedPage(pathname)) return;

  document
    .querySelectorAll('meta[name="sentry-trace"], meta[name="baggage"]')
    .forEach((tag) => tag.remove());
}
