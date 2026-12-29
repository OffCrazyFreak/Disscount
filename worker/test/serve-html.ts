import { vi } from "vitest";

/** Answers one URL with an HTML page and refuses any other request, as the frontend's mock server does. */
export function serveHtml(url: string, html: string): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL | Request) => {
      const requested = input instanceof Request ? input.url : String(input);

      if (requested !== url)
        throw new Error(`unexpected request to ${requested}`);

      return new Response(html, { headers: { "content-type": "text/html" } });
    }),
  );
}
