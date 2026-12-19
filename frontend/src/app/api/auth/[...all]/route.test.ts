import { describe, expect, it, vi } from "vitest";

const handler = vi.hoisted(() => ({
  POST: vi.fn(async (request: Request) => new Response(await request.text())),
  GET: vi.fn(async () => new Response(null)),
}));

vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("better-auth/next-js", () => ({ toNextJsHandler: () => handler }));

const { POST } = await import("@/app/api/auth/[...all]/route");
const { JSON_BODY_LIMIT } =
  await import("@/lib/backend-proxy/request/request-body");

function post(body: string) {
  return POST(
    new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    }),
  );
}

describe("POST /api/auth/[...all]", () => {
  it("hands a normal body to better-auth unchanged", async () => {
    const body = JSON.stringify({ email: "ana@example.com", password: "pw" });

    const response = await post(body);

    expect(await response.text()).toBe(body);
    expect(handler.POST).toHaveBeenCalledOnce();
  });

  it("refuses a body over the JSON cap before better-auth reads it", async () => {
    const response = await post("x".repeat(JSON_BODY_LIMIT + 1));

    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: "payload_too_large" });
    expect(handler.POST).not.toHaveBeenCalled();
  });
});
