import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const signServerToken = vi.fn(async (_: Record<string, unknown>) => "a-jwt");
vi.mock("@/lib/auth", () => ({ signServerToken }));

const { switchWeeklyEmail } = await import("@/lib/weekly-email/switch-by-link");
const { server } = await import("@/test/msw-server");

const ANA = "3f2b8c1e-0000-4000-8000-000000000001";
const OFF = { isOn: false, reason: "EMAIL_LINK", locale: "sl" } as const;

describe("switchWeeklyEmail", () => {
  it("asks the backend with a short token that opens only this", async () => {
    let sent: unknown;
    server.use(
      http.put("*/api/email/link/switch", async ({ request }) => {
        sent = await request.json();
        expect(request.headers.get("Authorization")).toBe("Bearer a-jwt");
        return HttpResponse.json({ wasChanged: true });
      }),
    );

    expect(await switchWeeklyEmail(ANA, OFF)).toBe(true);

    expect(sent).toMatchObject(OFF);
    const [claims] = signServerToken.mock.calls[0];
    expect(claims).toMatchObject({ sub: ANA, purpose: "email-link" });
    expect(claims).not.toHaveProperty("email");
    expect(Number(claims.exp) - Number(claims.iat)).toBe(60);
  });

  it("fails loudly when the backend refuses", async () => {
    server.use(
      http.put("*/api/email/link/switch", () =>
        HttpResponse.json(null, { status: 500 }),
      ),
    );

    await expect(switchWeeklyEmail(ANA, OFF)).rejects.toThrow("500");
  });
});
