import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { RESET_TOKEN_TTL_SECONDS } from "@/constants/auth/auth";

vi.mock("server-only", () => ({}));

// Each select resolves to the next queued rows; where clauses are kept for inspection.
const fake = vi.hoisted(() => ({
  selectResults: [] as { value?: string; id?: string }[][],
  selectWheres: [] as unknown[],
  inserted: vi.fn(),
  executed: vi.fn(),
  deleted: vi.fn(),
}));

vi.mock("@/db", () => {
  const select = () => ({
    from: () => ({
      where: (condition: unknown) => {
        fake.selectWheres.push(condition);
        return { limit: async () => fake.selectResults.shift() ?? [] };
      },
    }),
  });
  const client = {
    execute: async (query: unknown) => fake.executed(query),
    select,
    delete: () => ({
      where: async (condition: unknown) => fake.deleted(condition),
    }),
    insert: () => ({
      values: (row: unknown) => {
        fake.inserted(row);
        return { returning: async () => [{ id: "marker-1" }] };
      },
    }),
  };
  return {
    db: {
      ...client,
      transaction: (run: (tx: typeof client) => unknown) => run(client),
    },
  };
});

const {
  claimReauthCodeSend,
  claimResetEmail,
  claimSignUpNotice,
  claimVerificationEmail,
  isEmailChangeLive,
  markEmailChangeRequested,
} = await import("@/lib/auth/email/email-link-marker");

function render(condition: unknown) {
  return new PgDialect().sqlToQuery(condition as SQL);
}

function verificationToken(claims: object) {
  return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

const exp = Math.floor(Date.now() / 1000) + 3600;

describe("claimResetEmail", () => {
  it("looks up only the user's unexpired marker", async () => {
    fake.selectWheres.length = 0;
    await claimResetEmail("user-1", "token-2");

    const lookup = render(fake.selectWheres[0]);
    expect(lookup.sql).toBe(
      '("auth"."verification"."identifier" = $1 and "auth"."verification"."expires_at" > $2)',
    );
    expect(lookup.params[0]).toBe("reset-email:user-1");

    const lock = render(fake.executed.mock.calls[0][0]);
    expect(lock.sql).toContain("pg_advisory_xact_lock");
    expect(lock.params).toEqual(["reset-email:user-1"]);
  });

  it("skips while the marked link's reset row is still live", async () => {
    fake.selectResults.push([{ value: "token-1" }], [{ id: "row-1" }]);

    expect(await claimResetEmail("user-1", "token-2")).toBeNull();
    expect(fake.inserted).not.toHaveBeenCalled();
  });

  it("sends again once the marked link was used", async () => {
    fake.selectResults.push([{ value: "token-1" }], []);

    const release = await claimResetEmail("user-1", "token-2");

    expect(release).toBeTypeOf("function");
    expect(fake.inserted).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: "reset-email:user-1",
        value: "token-2",
      }),
    );
    const usedRowLookup = render(fake.selectWheres.at(-1));
    expect(usedRowLookup.sql).toBe(
      '("auth"."verification"."identifier" = $1 and "auth"."verification"."expires_at" > $2)',
    );
    expect(usedRowLookup.params[0]).toBe("reset-password:token-1");
  });

  it("release deletes the marker it wrote", async () => {
    const release = await claimResetEmail("user-1", "token-2");
    await release?.();

    expect(render(fake.deleted.mock.calls.at(-1)?.[0]).params).toEqual([
      "marker-1",
    ]);
  });
});

describe("claimVerificationEmail", () => {
  const signUpToken = verificationToken({ email: "person@example.com", exp });
  const changeToken = verificationToken({
    email: "old@example.com",
    updateTo: "new+deals@example.com",
    exp,
  });

  it("skips while a live marker covers the same address", async () => {
    fake.selectWheres.length = 0;
    fake.selectResults.push([{ value: "person@example.com" }]);

    expect(await claimVerificationEmail("user-1", signUpToken)).toBeNull();

    const lookup = render(fake.selectWheres[0]);
    expect(lookup.sql).toBe(
      '("auth"."verification"."identifier" = $1 and "auth"."verification"."expires_at" > $2)',
    );
    expect(lookup.params[0]).toBe("verification-email:user-1");
  });

  it("sends to a different address and marks the token's expiry", async () => {
    fake.selectResults.push([{ value: "old@example.com" }]);

    expect(await claimVerificationEmail("user-1", signUpToken)).toBeTypeOf(
      "function",
    );
    expect(fake.inserted).toHaveBeenCalledWith({
      identifier: "verification-email:user-1",
      value: "person@example.com",
      expiresAt: new Date(exp * 1000),
    });
  });

  it("skips a reloaded change-email confirmation while its link is live", async () => {
    fake.selectWheres.length = 0;
    fake.selectResults.push([{ value: "old@example.com" }]);

    expect(await claimVerificationEmail("user-1", changeToken)).toBeNull();
    // Plus tags reach one inbox, so alternating between two such links shares one marker.
    expect(render(fake.selectWheres[0]).params[0]).toBe(
      "change-email:user-1:new@example.com",
    );
  });

  it("sends a change-email link once the current address has changed", async () => {
    fake.selectResults.push([{ value: "older@example.com" }]);

    expect(await claimVerificationEmail("user-1", changeToken)).toBeTypeOf(
      "function",
    );
    expect(fake.inserted).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: "change-email:user-1:new@example.com",
        value: "old@example.com",
      }),
    );
    // The stale marker goes first, so a later lookup never meets two rows.
    expect(render(fake.deleted.mock.calls[0][0]).params).toEqual([
      "change-email:user-1:new@example.com",
    ]);
  });
});

describe("email change markers", () => {
  const CONFIRMATION = {
    email: "old@example.com",
    updateTo: "new@example.com",
    userId: "user-1",
    requestType: "change-email-confirmation",
    exp: 1_800_000_000,
  };

  function tokenOf(claims: object) {
    return `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;
  }

  it("marks the confirmation link until its token expires", async () => {
    fake.inserted.mockClear();

    await markEmailChangeRequested(tokenOf(CONFIRMATION));

    expect(fake.inserted).toHaveBeenCalledWith({
      identifier: "change-email:user-1:confirm:new@example.com",
      value: "old@example.com",
      expiresAt: new Date(CONFIRMATION.exp * 1000),
    });
  });

  it("matches a link by its own expiry, so a newer request does not revive a cancelled one", async () => {
    fake.selectWheres.length = 0;

    await isEmailChangeLive(CONFIRMATION);

    const lookup = render(fake.selectWheres[0]);
    expect(lookup.sql).toContain('"expires_at" = $3');
    expect(lookup.params[2]).toBe(
      new Date(CONFIRMATION.exp * 1000).toISOString(),
    );
  });

  it("looks up each link of a change under its own marker", async () => {
    fake.selectWheres.length = 0;
    fake.selectResults.push([{ id: "marker-1" }], []);
    const verification = {
      ...CONFIRMATION,
      requestType: "change-email-verification",
    };

    expect(await isEmailChangeLive(CONFIRMATION)).toBe(true);
    expect(await isEmailChangeLive(verification)).toBe(false);
    expect(
      fake.selectWheres.map((where) => render(where).params.slice(0, 2)),
    ).toEqual([
      ["change-email:user-1:confirm:new@example.com", "old@example.com"],
      ["change-email:user-1:new@example.com", "old@example.com"],
    ]);
  });
});

describe("claimReauthCodeSend", () => {
  it("refuses a second send while the first is on its way", async () => {
    fake.selectWheres.length = 0;
    fake.selectResults.push([{ value: "user-1" }]);

    expect(await claimReauthCodeSend("user-1")).toBeNull();
    expect(render(fake.selectWheres[0]).params[0]).toBe(
      "reauth-code-send:user-1",
    );
  });
});

describe("claimSignUpNotice", () => {
  it("skips while any notice from the last hour is unexpired", async () => {
    fake.selectWheres.length = 0;
    fake.selectResults.push([{ value: "notice-1" }]);

    expect(await claimSignUpNotice("user-1", "notice-2", false)).toBeNull();
    expect(render(fake.selectWheres[0]).params[0]).toBe(
      "sign-up-notice:user-1",
    );
  });

  it("claims an hour once the last notice expired", async () => {
    fake.inserted.mockClear();
    const before = Date.now();

    expect(await claimSignUpNotice("user-1", "notice-2", false)).toBeTypeOf(
      "function",
    );
    const [row] = fake.inserted.mock.calls[0];
    expect(row).toMatchObject({
      identifier: "sign-up-notice:user-1",
      value: "notice-2",
    });
    expect(row.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 60 * 60 * 1000,
    );
  });

  it("blocks no longer than the set-password link it mailed lives", async () => {
    fake.inserted.mockClear();
    const latest = Date.now() + RESET_TOKEN_TTL_SECONDS * 1000 + 5_000;

    await claimSignUpNotice("user-1", "notice-2", true);

    const [row] = fake.inserted.mock.calls[0];
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(latest);
  });
});
