import { describe, expect, it } from "vitest";
import { isIndexableOrigin } from "./indexing";

describe("isIndexableOrigin", () => {
  it("allows the production origin, with or without a trailing slash", () => {
    expect(isIndexableOrigin("https://pingai.eu")).toBe(true);
    expect(isIndexableOrigin("https://pingai.eu/")).toBe(true);
  });

  it("blocks dev, other subdomains and localhost", () => {
    expect(isIndexableOrigin("https://dev.pingai.eu")).toBe(false);
    expect(isIndexableOrigin("https://www.pingai.eu")).toBe(false);
    expect(isIndexableOrigin("https://disscount.me")).toBe(false);
    expect(isIndexableOrigin("http://pingai.eu")).toBe(false);
    expect(isIndexableOrigin("http://localhost:3000")).toBe(false);
  });

  it("blocks a missing or malformed value", () => {
    expect(isIndexableOrigin(undefined)).toBe(false);
    expect(isIndexableOrigin("not a url")).toBe(false);
  });
});
