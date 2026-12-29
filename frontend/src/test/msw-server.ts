import { http, HttpResponse } from "msw/http";
import { setupServer } from "msw/node";

// No handlers: each test declares its endpoints with server.use(), and setup.ts fails any request nobody declared.
export const server = setupServer();

export const currentSearchVersion = http.get(
  "*/api/cijene/search-version",
  () => HttpResponse.json({ rebuiltAt: "morning", current: true }),
);
