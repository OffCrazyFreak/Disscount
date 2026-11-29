import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit/limit-by-ip", () => ({
  limitByIp: async () => null,
}));

const { GET } = await import("@/app/api/cijene/stores/[chainCode]/route");

function storesOf(chainCode: string) {
  return GET(new Request(`http://localhost:3000/api/cijene/stores/x`), {
    params: Promise.resolve({ chainCode }),
  });
}

describe("GET /api/cijene/stores/[chainCode]", () => {
  // MSW fails any upstream call nobody declared, so reaching upstream would fail these too.
  it.each(["..", "../products", "konzum/..", "Konzum", ""])(
    "refuses %j before it reaches upstream",
    async (chainCode) => {
      const response = await storesOf(chainCode);

      expect(response.status).toBe(400);
    },
  );
});
