import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { JwtOptions } from "better-auth/plugins";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/erasure/erase-backend-account", () => ({
  eraseBackendAccount: vi.fn(),
}));
vi.mock("hibp", () => ({ pwnedPassword: vi.fn() }));

// Module load requires these; pg's Pool only connects on the first query, so none runs.
vi.stubEnv("DATABASE_URL", "postgres://test:test@localhost:5432/test");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
vi.stubEnv("BETTER_AUTH_SECRET", "test-secret-that-is-at-least-32-characters");
vi.stubEnv("NEXT_PUBLIC_GOOGLE_CLIENT_ID", "google-id");
vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
vi.stubEnv("FACEBOOK_CLIENT_ID", "facebook-id");
vi.stubEnv("FACEBOOK_CLIENT_SECRET", "facebook-secret");
vi.stubEnv("RESEND_API_KEY", "re_test");
vi.stubEnv("EMAIL_FROM", "test@example.com");

const { FACEBOOK_COMING_SOON } = await import("@/constants/auth/auth");
const { auth } = await import("@/lib/auth");
const { eraseBackendAccount } =
  await import("@/lib/auth/erasure/erase-backend-account");
const { pwnedPassword } = await import("hibp");

const expectedProviders = FACEBOOK_COMING_SOON
  ? ["google"]
  : ["google", "facebook"];

describe("Facebook behind FACEBOOK_COMING_SOON", () => {
  it("registers Facebook only once it is launched", async () => {
    const context = await auth.$context;

    expect(context.socialProviders.map((provider) => provider.id)).toEqual(
      expectedProviders,
    );
  });

  it("trusts Facebook for email-match linking only once it is launched", () => {
    expect(auth.options.account?.accountLinking?.trustedProviders).toEqual(
      FACEBOOK_COMING_SOON ? [] : ["facebook"],
    );
  });

  // Enabled, the call stores OAuth state in the database, which this test has none of.
  it.runIf(FACEBOOK_COMING_SOON)(
    "refuses a Facebook sign-in sent straight to the API",
    async () => {
      await expect(
        auth.api.signInSocial({
          body: { provider: "facebook", callbackURL: "/" },
        }),
      ).rejects.toMatchObject({ body: { code: "PROVIDER_NOT_FOUND" } });
    },
  );
});

// beforeDelete runs after better-auth's own checks and before the identity goes.
describe("account deletion", () => {
  it("erases the backend data for the deleted user before the identity", async () => {
    const beforeDelete = auth.options.user?.deleteUser?.beforeDelete;
    const deletedUser = { id: "user-1" } as Parameters<
      NonNullable<typeof beforeDelete>
    >[0];

    await beforeDelete?.(deletedUser);

    expect(eraseBackendAccount).toHaveBeenCalledWith(
      "user-1",
      expect.any(Function),
    );
  });
});

// The sessions list shows a country instead of an IP, read once when the session is created.
describe("session country", () => {
  it("stores the country the trusted request carried", async () => {
    const before = auth.options.databaseHooks?.session?.create?.before;
    const created = { userId: "user-1", token: "t" } as Parameters<
      NonNullable<typeof before>
    >[0];
    const ctx = {
      path: "/sign-in/social",
      headers: new Headers({ "cf-ipcountry": "HR" }),
    } as unknown as Parameters<NonNullable<typeof before>>[1];

    await expect(before?.(created, ctx)).resolves.toEqual({
      data: { ...created, country: "HR" },
    });
  });
});

// The catch-all exposes these endpoints, so the policy sits in hooks.before.
describe("new password policy", () => {
  const BREACHED = "password1234";

  const passwordSetters = [
    {
      path: "/sign-up/email",
      call: (password: string) =>
        auth.api.signUpEmail({
          body: { email: "new@example.com", name: "new", password },
        }),
    },
    {
      path: "/reset-password",
      call: (newPassword: string) =>
        auth.api.resetPassword({ body: { token: "token", newPassword } }),
    },
    {
      path: "/change-password",
      call: (newPassword: string) =>
        auth.api.changePassword({
          body: { currentPassword: "current", newPassword },
          headers: new Headers(),
        }),
    },
  ];

  it.each(passwordSetters)(
    "refuses a breached password on $path",
    async ({ call }) => {
      vi.mocked(pwnedPassword).mockResolvedValue(3);

      await expect(call(BREACHED)).rejects.toMatchObject({
        body: { code: "PASSWORD_BREACHED" },
      });
    },
  );

  it.each(passwordSetters)(
    "refuses a short password on $path",
    async ({ call }) => {
      vi.mocked(pwnedPassword).mockResolvedValue(0);

      await expect(call("short")).rejects.toMatchObject({
        body: { code: "PASSWORD_LENGTH_INVALID" },
      });
    },
  );
});

// Only the backend proxy may hold a backend token, and only our register route may sign anyone up.
describe("endpoints only server code may call", () => {
  it.each(["/api/auth/token", "/api/auth/token/"])(
    "answers 404 on %s",
    async (path) => {
      const response = await auth.handler(
        new Request(`http://localhost:3000${path}`),
      );

      expect(response.status).toBe(404);
    },
  );

  // Sign-up goes through /api/account/register, which holds the CSRF check, the per-IP limit and the name rule.
  it("answers 404 to a sign-up sent straight to the auth API", async () => {
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          email: "new@example.com",
          name: "x",
          password: "correct horse battery staple",
          image: "https://evil.example/pixel.png",
        }),
      }),
    );

    expect(response.status).toBe(404);
  });

  it("names the session in the backend's token, which a push device is tied to", async () => {
    const jwtPlugin = auth.options.plugins.find(({ id }) => id === "jwt") as {
      options?: {
        jwt?: { definePayload?: (session: object) => object | Promise<object> };
      };
    };

    const claims = await jwtPlugin.options?.jwt?.definePayload?.({
      user: { email: "ana@example.com", name: "Ana", image: null },
      session: { id: "session-1" },
    });

    expect(claims).toMatchObject({ sid: "session-1", name: "Ana" });
  });

  // /api/account/change-email holds the per-IP limit and the linked social account check.
  it("answers 404 to an email change sent straight to the auth API", async () => {
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/change-email", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ newEmail: "new@example.com" }),
      }),
    );

    expect(response.status).toBe(404);
  });

  it.each([
    ["/verify-password", { password: "a guess" }],
    ["/get-access-token", { accountId: "1" }],
    ["/refresh-token", { accountId: "1" }],
    ["/account-info", {}],
  ])("answers 404 to %s, which the app never calls", async (path, body) => {
    const response = await auth.handler(
      new Request(`http://localhost:3000/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(body),
      }),
    );

    expect(response.status).toBe(404);
  });

  it("refuses a sign-in with a Google token instead of Google's page", async () => {
    await expect(
      auth.api.signInSocial({
        body: { provider: "google", idToken: { token: "stolen" } },
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("limits password changes like the other password checks", () => {
    const rules = auth.options.rateLimit?.customRules;

    expect(rules?.["/change-password"]).toEqual(
      rules?.["/reauth/verify-password"],
    );
  });

  it("still mints for server code that calls auth.api directly", async () => {
    await expect(
      auth.api.getToken({ headers: new Headers() }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });
});

// disabledPaths match after trailing slashes go and dot segments collapse; other spellings must miss the router.
describe("other spellings of a disabled path", () => {
  // The limiter writes to Postgres before the router matches, and this suite has no database.
  let limiterWasOn: boolean;

  beforeAll(async () => {
    const context = await auth.$context;
    limiterWasOn = context.rateLimit.enabled;
    context.rateLimit.enabled = false;
  });

  afterAll(async () => {
    (await auth.$context).rateLimit.enabled = limiterWasOn;
  });

  it.each([
    ["a double slash", "GET", "/api/auth//token"],
    ["a trailing double slash", "GET", "/api/auth/token//"],
    ["a percent-encoded letter", "GET", "/api/auth/t%6Fken"],
    ["a dot segment", "GET", "/api/auth/x/../token"],
    ["an encoded dot segment", "GET", "/api/auth/x/%2e%2e/token"],
    ["a single dot segment", "GET", "/api/auth/./token"],
    ["another letter case", "GET", "/api/auth/TOKEN"],
    ["a double slash", "POST", "/api/auth/sign-up//email"],
    ["a trailing slash", "POST", "/api/auth/sign-up/email/"],
    ["a percent-encoded letter", "POST", "/api/auth/sign-up/%65mail"],
    ["a dot segment", "POST", "/api/auth/sign-up/x/../email"],
  ])("answers 404 to %s: %s %s", async (_, method, path) => {
    const response = await auth.handler(
      new Request(`http://localhost:3000${path}`, {
        method,
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
        },
        body:
          method === "POST"
            ? JSON.stringify({
                email: "new@example.com",
                name: "x",
                password: "correct horse battery staple",
              })
            : undefined,
      }),
    );

    expect(response.status).toBe(404);
  });

  it("still routes a canonical path through the same handler", async () => {
    const response = await auth.handler(
      new Request("http://localhost:3000/api/auth/ok"),
    );

    expect(response.status).toBe(200);
  });
});

describe("signing key reads", () => {
  type IJwtAdapter = NonNullable<JwtOptions["adapter"]>;
  type IKeyContext = Parameters<NonNullable<IJwtAdapter["getJwks"]>>[0];

  const jwtPlugin = auth.options.plugins.find((plugin) => plugin.id === "jwt");
  const store = (jwtPlugin?.options as JwtOptions)
    .adapter as Required<IJwtAdapter>;

  const key = {
    id: "key-1",
    publicKey: "{}",
    privateKey: "{}",
    createdAt: new Date(),
  };

  function keyContext(path: string) {
    const findMany = vi.fn().mockResolvedValue([key]);
    const create = vi.fn().mockResolvedValue(key);
    const ctx = {
      path,
      context: { adapter: { findMany, create } },
    } as unknown as IKeyContext;

    return { ctx, findMany, create };
  }

  // Creating a key empties the in-process cache, so each test starts cold.
  beforeEach(async () => {
    await store.createJwk(key, keyContext("/token").ctx);
  });

  it("reads the key list once across repeated token mints", async () => {
    const { ctx, findMany } = keyContext("/token");

    await store.getJwks(ctx);
    await store.getJwks(ctx);

    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it("reads the table again after a new key is created", async () => {
    const { ctx, findMany } = keyContext("/token");

    await store.getJwks(ctx);
    await store.createJwk(key, ctx);
    await store.getJwks(ctx);

    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it("always reads the table for the key list Spring fetches", async () => {
    const { ctx: mint } = keyContext("/token");
    const { ctx, findMany } = keyContext("/jwks");

    await store.getJwks(mint);
    await store.getJwks(ctx);
    await store.getJwks(ctx);

    expect(findMany).toHaveBeenCalledTimes(2);
  });
});

// Runs the real plugin over a stubbed table, so a mismatch between our key adapter and the plugin shows up.
describe("signing through the jwt plugin", () => {
  it("signs with a key that the published key list contains", async () => {
    const context = await auth.$context;
    const rows: Record<string, unknown>[] = [];

    // Creating a key empties the in-process cache the tests above filled with a fake key.
    const store = (
      auth.options.plugins.find((plugin) => plugin.id === "jwt")
        ?.options as JwtOptions
    ).adapter as Required<NonNullable<JwtOptions["adapter"]>>;

    await store.createJwk(
      { publicKey: "{}", privateKey: "{}", createdAt: new Date() },
      {
        path: "/token",
        context: { adapter: { create: vi.fn().mockResolvedValue({}) } },
      } as unknown as Parameters<typeof store.createJwk>[1],
    );

    vi.spyOn(context.adapter, "findMany").mockImplementation(async () =>
      structuredClone(rows),
    );
    vi.spyOn(context.adapter, "create").mockImplementation(async ({ data }) => {
      const row = { ...data, id: `key-${rows.length + 1}` };

      rows.push(row);

      return structuredClone(row);
    });

    const { token } = await auth.api.signJWT({
      body: { payload: { sub: "user-1" } },
    });
    const { keys } = await auth.api.getJwks();

    const header = JSON.parse(
      Buffer.from(token.split(".")[0], "base64url").toString(),
    ) as { kid: string };

    expect(rows).toHaveLength(1);
    expect(keys.map((published) => published.kid)).toContain(header.kid);
  });
});

// A unit test of the guard alone would pass even if index.ts stopped calling it.
describe("update-user profile fields", () => {
  it("refuses a name outside the username rule before any session lookup", async () => {
    await expect(
      auth.api.updateUser({ body: { name: "a" }, headers: new Headers() }),
    ).rejects.toMatchObject({
      statusCode: 400,
      body: { code: "PROFILE_FIELD_INVALID" },
    });
  });

  it("refuses a picture on a foreign host", async () => {
    await expect(
      auth.api.updateUser({
        body: { image: "https://evil.example/pixel.png" },
        headers: new Headers(),
      }),
    ).rejects.toMatchObject({ body: { code: "PROFILE_FIELD_INVALID" } });
  });
});
