import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  credentialRows: [{ id: "credential-1" }] as { id: string }[],
  sendPasswordReset: vi.fn(async () => {}),
  sendVerificationEmail: vi.fn(async (_message: { url: string }) => {}),
  claimResetEmail: vi.fn(),
  claimVerificationEmail: vi.fn(),
  updateUser: vi.fn(async (_values: unknown) => {}),
  deleteAccounts: vi.fn(async (_condition: unknown) => {}),
  captureMessage: vi.fn(),
}));

vi.mock("@sentry/nextjs", () => ({ captureMessage: mocks.captureMessage }));

vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => mocks.credentialRows }),
      }),
    }),
    transaction: async (run: (tx: unknown) => Promise<void>) =>
      run({
        delete: () => ({
          where: async (condition: unknown) => mocks.deleteAccounts(condition),
        }),
        update: () => ({
          set: (values: unknown) => ({
            where: async () => mocks.updateUser(values),
          }),
        }),
      }),
  },
}));

vi.mock("@/lib/email", () => ({
  emailService: {
    sendPasswordReset: mocks.sendPasswordReset,
    sendSetPassword: vi.fn(async () => {}),
    sendVerificationEmail: mocks.sendVerificationEmail,
  },
}));

vi.mock("@/lib/auth/email/email-link-marker", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  claimResetEmail: mocks.claimResetEmail,
  claimVerificationEmail: mocks.claimVerificationEmail,
}));

const {
  dispatchResetPasswordEmail,
  dispatchVerificationEmail,
  secureAccountAfterReset,
} = await import("@/lib/auth/email/callbacks");

const TOKEN = `h.${Buffer.from('{"email":"person@example.com"}').toString("base64url")}.s`;

const args = [
  "user-1",
  "person@example.com",
  "https://pingai.eu/link",
  TOKEN,
  "hr",
] as const;

describe("dispatchResetPasswordEmail", () => {
  it("sends nothing while an earlier reset link is still live", async () => {
    mocks.claimResetEmail.mockResolvedValueOnce(null);

    await dispatchResetPasswordEmail(...args);

    expect(mocks.claimResetEmail).toHaveBeenCalledWith("user-1", TOKEN);
    expect(mocks.sendPasswordReset).not.toHaveBeenCalled();
  });

  it("sends when no other link is live", async () => {
    const release = vi.fn(async () => {});
    mocks.claimResetEmail.mockResolvedValueOnce(release);

    await dispatchResetPasswordEmail(...args);

    expect(mocks.sendPasswordReset).toHaveBeenCalledOnce();
    expect(release).not.toHaveBeenCalled();
  });

  it("releases its claim when the send fails, so the next request can send", async () => {
    const release = vi.fn(async () => {});
    mocks.claimResetEmail.mockResolvedValueOnce(release);
    mocks.sendPasswordReset.mockRejectedValueOnce(new Error("provider down"));

    await expect(dispatchResetPasswordEmail(...args)).rejects.toThrow(
      "provider down",
    );
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("dispatchVerificationEmail", () => {
  it("sends nothing while an earlier verification link is still live", async () => {
    mocks.claimVerificationEmail.mockResolvedValueOnce(null);

    await dispatchVerificationEmail(...args);

    expect(mocks.claimVerificationEmail).toHaveBeenCalledWith("user-1", TOKEN);
    expect(mocks.sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("sends when no other link is live", async () => {
    mocks.claimVerificationEmail.mockResolvedValueOnce(async () => {});

    await dispatchVerificationEmail(...args);

    expect(mocks.sendVerificationEmail).toHaveBeenCalledOnce();
  });

  it("keeps the send error when the release fails too", async () => {
    mocks.claimVerificationEmail.mockResolvedValueOnce(async () => {
      throw new Error("release failed");
    });
    mocks.sendVerificationEmail.mockRejectedValueOnce(new Error("capped"));

    await expect(dispatchVerificationEmail(...args)).rejects.toThrow("capped");
  });

  it.each([
    ["a new sign-up", {}, false],
    ["a changed address", { updateTo: "new@example.com" }, true],
  ])("tells the mail that it is for %s", async (_, claims, isEmailChange) => {
    mocks.claimVerificationEmail.mockResolvedValueOnce(vi.fn());
    const token = `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s`;

    await dispatchVerificationEmail(args[0], args[1], args[2], token, args[4]);

    expect(mocks.sendVerificationEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ isEmailChange }),
    );
  });

  it("releases its claim when the send fails", async () => {
    const release = vi.fn(async () => {});
    mocks.claimVerificationEmail.mockResolvedValueOnce(release);
    mocks.sendVerificationEmail.mockRejectedValueOnce(new Error("capped"));

    await expect(dispatchVerificationEmail(...args)).rejects.toThrow("capped");
    expect(release).toHaveBeenCalledOnce();
  });
});

describe("verification link landing", () => {
  const signInLink =
    "https://pingai.eu/api/auth/verify-email?token=jwt.part.sig&callbackURL=%2F";

  it("lands a link sent on sign-in on the email-verified modal", async () => {
    mocks.claimVerificationEmail.mockResolvedValueOnce(async () => {});

    await dispatchVerificationEmail(
      "user-1",
      "person@example.com",
      signInLink,
      TOKEN,
      "en",
    );

    const [message] = mocks.sendVerificationEmail.mock.calls.at(-1) ?? [];
    const link = new URL(message?.url ?? "");
    expect(link.searchParams.get("callbackURL")).toBe(
      "/en?modal=email-verified",
    );
    expect(link.searchParams.get("token")).toBe("jwt.part.sig");
  });

  it("keeps a callback the caller chose, such as the change-email modal", async () => {
    mocks.claimVerificationEmail.mockResolvedValueOnce(async () => {});
    const changeLink =
      "https://pingai.eu/api/auth/verify-email?token=t&callbackURL=%2F%3Fmodal%3Demail-changed";

    await dispatchVerificationEmail(
      "user-1",
      "person@example.com",
      changeLink,
      TOKEN,
      "hr",
    );

    expect(mocks.sendVerificationEmail).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: changeLink }),
    );
  });
});

function deletedRows() {
  return mocks.deleteAccounts.mock.calls.map(([condition]) => {
    const { sql, params } = new PgDialect().sqlToQuery(condition as SQL);
    return { sql, params };
  });
}

const OPEN_EMAIL_CHANGES = {
  sql: '"auth"."verification"."identifier" like $1',
  params: ["change-email:user-1:%"],
};

const OPEN_RESET_LINKS = {
  sql: '("auth"."verification"."identifier" in ($1, $2) or ("auth"."verification"."identifier" like $3 and "auth"."verification"."value" = $4))',
  params: [
    "reset-email:user-1",
    "breach-recovery:user-1",
    "reset-password:%",
    "user-1",
  ],
};

describe("secureAccountAfterReset", () => {
  it("drops what a squatter prepared and verifies the address the reset just proved", async () => {
    mocks.deleteAccounts.mockClear();

    await secureAccountAfterReset({ id: "user-1", emailVerified: false });

    expect(deletedRows()).toEqual([
      OPEN_EMAIL_CHANGES,
      OPEN_RESET_LINKS,
      {
        sql: '("auth"."account"."user_id" = $1 and "auth"."account"."provider_id" <> $2)',
        params: ["user-1", "credential"],
      },
      { sql: '"auth"."session"."user_id" = $1', params: ["user-1"] },
    ]);
    expect(mocks.updateUser).toHaveBeenCalledWith({ emailVerified: true });
  });

  it("cancels only open links on a verified account", async () => {
    mocks.updateUser.mockClear();
    mocks.deleteAccounts.mockClear();

    await secureAccountAfterReset({ id: "user-1", emailVerified: true });

    expect(deletedRows()).toEqual([OPEN_EMAIL_CHANGES, OPEN_RESET_LINKS]);
    expect(mocks.updateUser).not.toHaveBeenCalled();
  });

  it("never throws and reports the failure, as the password is already changed", async () => {
    mocks.deleteAccounts.mockRejectedValueOnce(new Error("db down"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});

    await expect(
      secureAccountAfterReset({ id: "user-1", emailVerified: false }),
    ).resolves.toBeUndefined();
    expect(mocks.captureMessage).toHaveBeenCalledWith(
      "Securing the account after reset failed: Error",
      "error",
    );
  });
});
