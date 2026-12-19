import { describe, expect, it } from "vitest";

import { rateLimitAddress } from "@/lib/rate-limit/rate-limit-address";

describe("rateLimitAddress", () => {
  it("keeps an IPv4 address whole", () => {
    expect(rateLimitAddress("203.0.113.7")).toBe("203.0.113.7");
  });

  it("puts every address of one IPv6 /64 in one bucket", () => {
    expect(rateLimitAddress("2001:db8:1:2::1")).toBe(
      "2001:0db8:0001:0002::/64",
    );
    expect(rateLimitAddress("2001:DB8:1:2:ffff:ffff:ffff:ffff")).toBe(
      "2001:0db8:0001:0002::/64",
    );
    expect(rateLimitAddress("2001:db8:1:3::1")).toBe(
      "2001:0db8:0001:0003::/64",
    );
  });

  it("expands a short prefix written with ::", () => {
    expect(rateLimitAddress("2001:db8::1")).toBe("2001:0db8:0000:0000::/64");
  });

  it.each([
    "::ffff:203.0.113.7",
    "::FFFF:cb00:7107",
    "0:0:0:0:0:ffff:cb00:7107",
    "0000:0000:0000:0000:0000:ffff:203.0.113.7",
  ])("keys the IPv4-mapped %s as the IPv4 address it carries", (mapped) => {
    expect(rateLimitAddress(mapped)).toBe("203.0.113.7");
  });

  it("counts a dotted IPv4 tail as two groups", () => {
    expect(rateLimitAddress("1:2::3:4:5:192.0.2.1")).toBe(
      rateLimitAddress("1:2::3:4:5:c000:201"),
    );
    expect(rateLimitAddress("1:2::3:4:5:192.0.2.1")).toBe(
      "0001:0002:0000:0003::/64",
    );
  });
});
