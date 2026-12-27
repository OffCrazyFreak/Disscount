import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./content-security-policy";

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split("; ").map((part) => {
      const [name, ...sources] = part.split(" ");
      return [name, sources];
    }),
  );
}

function sourcesOf(policy: string, directive: string): string[] | undefined {
  return directives(policy).get(directive);
}

const PRODUCTION = buildContentSecurityPolicy(false);
const DEVELOPMENT = buildContentSecurityPolicy(true);

describe("buildContentSecurityPolicy", () => {
  it("pins every production directive", () => {
    expect(Object.fromEntries(directives(PRODUCTION))).toEqual({
      "default-src": ["'self'"],
      "script-src": [
        "'self'",
        "'unsafe-inline'",
        "'wasm-unsafe-eval'",
        "blob:",
        "https://cloud.umami.is",
      ],
      "script-src-attr": ["'none'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": [
        "'self'",
        "data:",
        "blob:",
        "https://*.pingai.eu",
        "https://*.disscount.me",
        "https://images.openfoodfacts.org",
        "https://images.openbeautyfacts.org",
        "https://images.openproductsfacts.org",
        "https://images.openpetfoodfacts.org",
        "https://images.icecat.biz",
        "https://*.googleusercontent.com",
      ],
      "font-src": ["'self'", "data:"],
      "connect-src": [
        "'self'",
        "https://*.pingai.eu",
        "https://*.disscount.me",
        "https://images.openfoodfacts.org",
        "https://images.openbeautyfacts.org",
        "https://images.openproductsfacts.org",
        "https://images.openpetfoodfacts.org",
        "https://images.icecat.biz",
        "https://*.googleusercontent.com",
        "https://cloud.umami.is",
        "https://gateway.umami.is",
        "https://tiles.openfreemap.org",
      ],
      "frame-src": ["'none'"],
      "worker-src": ["'self'", "blob:"],
      "frame-ancestors": ["'none'"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
      "form-action": ["'self'"],
      "upgrade-insecure-requests": [],
    });
  });

  it("adds eval and the hot reload WebSocket only in development", () => {
    expect(sourcesOf(DEVELOPMENT, "script-src")).toContain("'unsafe-eval'");
    expect(sourcesOf(DEVELOPMENT, "connect-src")).toEqual(
      expect.arrayContaining(["ws:", "wss:"]),
    );

    expect(sourcesOf(PRODUCTION, "script-src")).not.toContain("'unsafe-eval'");
    expect(sourcesOf(PRODUCTION, "connect-src")).not.toContain("ws:");
    expect(sourcesOf(PRODUCTION, "connect-src")).not.toContain("wss:");
  });

  it("upgrades insecure requests only in production, as dev serves plain http", () => {
    expect(directives(PRODUCTION).has("upgrade-insecure-requests")).toBe(true);
    expect(directives(DEVELOPMENT).has("upgrade-insecure-requests")).toBe(
      false,
    );
  });

  it("allows no bare scheme source that would match any host", () => {
    for (const policy of [PRODUCTION, DEVELOPMENT]) {
      for (const sources of directives(policy).values()) {
        expect(sources).not.toContain("https:");
        expect(sources).not.toContain("http:");
      }
    }
  });
});
