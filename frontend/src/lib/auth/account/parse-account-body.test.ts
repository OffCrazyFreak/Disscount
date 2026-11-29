import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

const { parseAccountBody } =
  await import("@/lib/auth/account/parse-account-body");
const { JSON_BODY_LIMIT } =
  await import("@/lib/backend-proxy/request/request-body");

const schema = z.object({ email: z.string() });

function post(body: BodyInit) {
  return new Request("http://localhost/api/account/register", {
    method: "POST",
    body,
  });
}

describe("parseAccountBody", () => {
  it("reads a JSON body that fits the schema", async () => {
    const parsed = await parseAccountBody(
      post(JSON.stringify({ email: "a@b.hr" })),
      schema,
    );

    expect(parsed).toEqual({ data: { email: "a@b.hr" } });
  });

  it("refuses a body over the proxy's JSON cap without parsing it", async () => {
    const parsed = await parseAccountBody(
      post("x".repeat(JSON_BODY_LIMIT + 1)),
      schema,
    );

    expect(parsed.response?.status).toBe(413);
    expect(await parsed.response?.json()).toEqual({
      error: "payload_too_large",
    });
  });

  it("tells unreadable JSON apart from a schema miss", async () => {
    const unreadable = await parseAccountBody(post("{"), schema);
    const mismatched = await parseAccountBody(post("{}"), schema);

    expect(await unreadable.response?.json()).toEqual({
      error: "invalid_request",
    });
    expect(await mismatched.response?.json()).toEqual({
      error: "invalid_input",
    });
  });
});
