import { describe, expect, it } from "vitest";
import { APIError } from "better-auth/api";

import { assertProfileFieldsAllowed } from "@/lib/auth/account/profile-fields-guard";

const GOOGLE_PICTURE =
  "https://lh3.googleusercontent.com/a/ACg8ocJ-picture=s96-c";

function updateUser(body: Record<string, unknown>) {
  return () => assertProfileFieldsAllowed("/update-user", body);
}

function refusalOf(run: () => void) {
  try {
    run();
  } catch (error) {
    return error;
  }

  return null;
}

describe("assertProfileFieldsAllowed", () => {
  it("lets the locale change through, the one field the app sends", () => {
    expect(updateUser({ locale: "en" })).not.toThrow();
  });

  it("accepts a name within the username rule and the Google picture", () => {
    expect(updateUser({ name: "ana", image: GOOGLE_PICTURE })).not.toThrow();
    expect(updateUser({ image: null })).not.toThrow();
  });

  it.each([
    ["a one letter name", { name: "a" }],
    ["a name over 40 characters", { name: "a".repeat(41) }],
    ["a name that is not text", { name: 42 }],
    ["a picture on another host", { image: "https://evil.example/pixel.png" }],
    [
      "a lookalike Google host",
      { image: "https://lh3.googleusercontent.com.evil.example/a.png" },
    ],
    [
      "a picture over plain http",
      { image: "http://lh3.googleusercontent.com/a" },
    ],
    ["a data URL", { image: "data:image/png;base64,AAAA" }],
  ])("refuses %s with a 400", (_label, body) => {
    const refusal = refusalOf(updateUser(body));

    expect(refusal).toBeInstanceOf(APIError);
    expect((refusal as APIError).statusCode).toBe(400);
  });

  it("leaves every other endpoint alone", () => {
    expect(() =>
      assertProfileFieldsAllowed("/sign-up/email", { name: "a" }),
    ).not.toThrow();
  });
});
