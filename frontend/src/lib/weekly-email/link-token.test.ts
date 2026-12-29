import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { readOffToken, readUndoToken, signOffToken, signUndoToken } =
  await import("@/lib/weekly-email/link-token");

const ANA = "3f2b8c1e-0000-4000-8000-000000000001";
const IVO = "3f2b8c1e-0000-4000-8000-000000000002";
const HOUR = 60 * 60 * 1000;

beforeEach(() => vi.stubEnv("UNSUBSCRIBE_SECRET", "a-secret-for-tests"));
afterEach(() => vi.unstubAllEnvs());

describe("the link that turns the weekly email off", () => {
  it("names its person and holds no address", () => {
    const token = signOffToken(ANA);

    expect(readOffToken(token)).toBe(ANA);
    expect(encodeURIComponent(token)).toBe(token);
  });

  it.each([
    ["another person's", () => signOffToken(ANA).replace(ANA, IVO)],
    ["one that turns it on", () => signUndoToken(ANA)],
    ["a cut one", () => signOffToken(ANA).slice(0, -1)],
    ["an empty one", () => ""],
    ["no token at all", () => "v1.not-a-person.x"],
  ])("refuses %s", (_, forge) => {
    expect(readOffToken(forge())).toBeNull();
  });

  it("is worth nothing once the secret changes", () => {
    const token = signOffToken(ANA);
    vi.stubEnv("UNSUBSCRIBE_SECRET", "another-secret");

    expect(readOffToken(token)).toBeNull();
  });
});

describe("the token that takes it back", () => {
  it("lasts half an hour", () => {
    const now = Date.now();
    const token = signUndoToken(ANA, now);

    expect(readUndoToken(token, now)).toBe(ANA);
    expect(readUndoToken(token, now + HOUR)).toBeNull();
  });

  it("cannot be the link from an email, or last longer than signed", () => {
    const now = Date.now();
    const token = signUndoToken(ANA, now);
    const [version, person, expiry, seal] = token.split(".");
    const longer = [version, person, Number(expiry) + HOUR, seal].join(".");

    expect(readUndoToken(signOffToken(ANA))).toBeNull();
    expect(readUndoToken(longer, now)).toBeNull();
  });
});
