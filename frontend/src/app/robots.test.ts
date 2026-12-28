import { describe, expect, it, vi } from "vitest";

import robots from "@/app/robots";
vi.mock("@/lib/env", () => ({ appUrl: () => "https://pingai.eu" }));

describe("robots", () => {
  it("points crawlers at the sitemap index alone", () => {
    expect(robots().sitemap).toBe("https://pingai.eu/sitemap-index.xml");
  });

  it("does not advertise a preview catalogue", async () => {
    vi.resetModules();
    vi.doMock("@/lib/env", () => ({ appUrl: () => "https://dev.pingai.eu" }));
    try {
      const { default: preview } = await import("@/app/robots");
      expect(preview().sitemap).toBeUndefined();
    } finally {
      vi.doUnmock("@/lib/env");
    }
  });

  it("keeps private pages out in every locale", () => {
    const { rules } = robots();
    const disallow = Array.isArray(rules) ? [] : rules.disallow;

    expect(disallow).toEqual(
      expect.arrayContaining(["/watchlist", "/en/watchlist", "/api/"]),
    );
    expect(disallow).not.toContain("/shopping-lists");
  });
});
