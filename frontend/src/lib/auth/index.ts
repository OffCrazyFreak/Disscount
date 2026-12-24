import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt, type Jwk } from "better-auth/plugins";
import { getCurrentAdapter, type GenericEndpointContext } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";

import { db } from "@/db";
import { createTranslator } from "next-intl";

import { z } from "zod";
import { LOCALES } from "@/i18n/locales";
import { loadMessages } from "@/i18n/load-messages";
import { appUrl } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";
import { emailService } from "@/lib/email";
import { userLocale } from "@/lib/email/email-copy";
import {
  dispatchResetPasswordEmail,
  dispatchVerificationEmail,
  hasLinkedSocialAccount,
  logEmailFailure,
  secureAccountAfterReset,
} from "@/lib/auth/email/callbacks";
import {
  cancelledEmailChange,
  endOldEmailAccess,
  openedEmailChange,
} from "@/lib/auth/email/pending-email-change";
import { isForeignIdentity } from "@/lib/auth/account/foreign-identity";
import { markEmailChangeRequested } from "@/lib/auth/email/email-link-marker";
import { notifyExistingAccount } from "@/lib/auth/email/existing-account-notice";
import {
  BACKEND_TOKEN_TTL_MINUTES,
  FACEBOOK_COMING_SOON,
  RESET_TOKEN_TTL_SECONDS,
} from "@/constants/auth/auth";
import { assertPasswordAcceptable } from "@/lib/auth/password/breached-password";
import { refuseBreachedSignIn } from "@/lib/auth/password/refuse-breached-sign-in";
import { recordLastLogin } from "@/lib/auth/account/record-last-login";
import { assertProfileFieldsAllowed } from "@/lib/auth/account/profile-fields-guard";
import {
  eraseBackendAccount,
  type SignJwt,
} from "@/lib/auth/erasure/erase-backend-account";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/password/password-policy";
import { CLIENT_IP_HEADER, trustedCountry } from "@/lib/client-ip/client-ip";
import { guardSensitiveAction } from "@/lib/auth/reauth/sensitive-action-guard";
import { reauth } from "@/lib/auth/reauth/reauth-plugin";
import { hostOnlyAuthCookies } from "@/lib/auth/host-only-cookies";
import {
  confirmedEmailChange,
  notifyEmailChanged,
  notifyPasswordChanged,
} from "@/lib/auth/email/security-notifications";
import { recordSecurityEvent } from "@/lib/security-events/record-security-event";
import {
  recordEndpointOutcome,
  recordIdentityLinked,
  recordIdentityUnlinked,
  recordSignIn,
  recordSignOut,
  recordUserCreated,
} from "@/lib/security-events/auth-security-events";

const BETTER_AUTH_URL = serverEnv.BETTER_AUTH_URL;
const BETTER_AUTH_SECRET = serverEnv.BETTER_AUTH_SECRET;
const GOOGLE_CLIENT_ID = serverEnv.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = serverEnv.GOOGLE_CLIENT_SECRET;
const FACEBOOK_CLIENT_ID = serverEnv.FACEBOOK_CLIENT_ID;
const FACEBOOK_CLIENT_SECRET = serverEnv.FACEBOOK_CLIENT_SECRET;

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

// Guesses per client address; a correct proof lasts 15 minutes, so an honest person needs very few.
const PROOF_RATE_LIMIT = { window: 15 * 60, max: 5 };

// /set-password is server-only with no HTTP path, so its route calls assertPasswordAcceptable itself.
const NEW_PASSWORD_FIELDS: Record<string, string> = {
  "/sign-up/email": "password",
  "/reset-password": "newPassword",
  "/change-password": "newPassword",
};

// Signed with better-auth's own JWKS keys, which the backend already trusts.
export async function signServerToken(
  ...[payload]: Parameters<SignJwt>
): Promise<string> {
  const { token } = await auth.api.signJWT({ body: { payload } });
  return token;
}

const JWKS_PATH = "/jwks";
const SIGNING_KEYS_CACHE_MS = 5 * 60 * 1000;

// Bounds a stolen key to 90 days; drizzle 0013 dates keys made before this, and signing skips expired cached keys.
const SIGNING_KEY_ROTATION_SECONDS = 90 * 24 * 60 * 60;
// /jwks keeps a retired key this long: far past the 2 minute token, and Spring refetches /jwks on an unknown kid.
const RETIRED_KEY_GRACE_SECONDS = 24 * 60 * 60;

// The proxy signs a token on every call; the session is still read each time, only the key list is reused.
function cachedSigningKeys() {
  let cached: { keys: Jwk[]; readAt: number } | null = null;
  let keysCreated = 0;

  // Same as the plugin's own adapter: inside a transaction, read and write through it.
  async function adapterOf(ctx: GenericEndpointContext) {
    return getCurrentAdapter(ctx.context.adapter);
  }

  async function readKeys(ctx: GenericEndpointContext) {
    return (await adapterOf(ctx)).findMany<Jwk>({ model: "jwks" });
  }

  return {
    async getJwks(ctx: GenericEndpointContext) {
      // Spring reads /jwks, which must list a key another instance just created.
      if (ctx.path === JWKS_PATH) return readKeys(ctx);

      if (cached && Date.now() - cached.readAt < SIGNING_KEYS_CACHE_MS) {
        return cached.keys;
      }

      const createdBeforeRead = keysCreated;
      const keys = await readKeys(ctx);

      // A key created while this read ran is missing from it.
      if (createdBeforeRead === keysCreated) {
        cached = keys.length > 0 ? { keys, readAt: Date.now() } : null;
      }

      return keys;
    },

    async createJwk(data: Omit<Jwk, "id">, ctx: GenericEndpointContext) {
      const adapter = await adapterOf(ctx);
      const key = await adapter.create<Omit<Jwk, "id">, Jwk>({
        model: "jwks",
        data,
      });
      keysCreated += 1;
      cached = null;

      return key;
    },
  };
}

export const auth = betterAuth({
  baseURL: BETTER_AUTH_URL,
  secret: BETTER_AUTH_SECRET,

  database: drizzleAdapter(db, { provider: "pg" }),

  advanced: {
    database: {
      generateId: "uuid",
    },
    // The auth route rewrites this header from the trusted proxy hop, so a forged value never reaches the limiter.
    ipAddress: {
      ipAddressHeaders: [CLIENT_IP_HEADER],
    },
    ...hostOnlyAuthCookies(BETTER_AUTH_URL),
  },

  // Stored in Postgres so counters survive a deploy and every route bundle shares them.
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/reauth/verify-password": PROOF_RATE_LIMIT,
      "/reauth/send-code": PROOF_RATE_LIMIT,
      "/reauth/verify-code": PROOF_RATE_LIMIT,
      // Carries the password or code itself, so it is a guessing surface too.
      "/delete-user": PROOF_RATE_LIMIT,
      "/change-password": PROOF_RATE_LIMIT,
    },
  },

  session: {
    additionalFields: {
      // Set from the request at sign-in only, never from the client.
      country: { type: "string", required: false, input: false },
    },
    expiresIn: SESSION_TTL_SECONDS,
    // Rewritten at most once a day, and only when the session is used.
    updateAge: 60 * 60 * 24,
    // security-policy.ts owns freshness; the one day default would fail a code-proven delete.
    freshAge: 0,
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN_LENGTH,
    // Backstop only: better-auth counts UTF-16 units, our policy caps at 128 code points.
    maxPasswordLength: 512,
    // Gates credential login only; OAuth users take the provider's email_verified claim.
    requireEmailVerification: true,
    resetPasswordTokenExpiresIn: RESET_TOKEN_TTL_SECONDS,
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }, request) => {
      await secureAccountAfterReset(user);
      notifyPasswordChanged(user);
      await recordSecurityEvent("authn_password_reset", {
        userId: user.id,
        headers: request?.headers,
      });
    },
    // Fire-and-forget like the sends below, so a registered address answers no slower.
    onExistingUserSignUp: async ({ user }) => {
      void notifyExistingAccount(user).catch(
        logEmailFailure("existing-account notice"),
      );
    },
    sendResetPassword: async ({ user, url, token }) => {
      // Fire-and-forget, so response time is no email-enumeration oracle.
      void dispatchResetPasswordEmail(
        user.id,
        user.email,
        url,
        token,
        userLocale(user),
      ).catch(logEmailFailure("password-reset"));
    },
  },

  emailVerification: {
    sendOnSignUp: true,
    // Sent only after a correct password; the one-live-link rule keeps retries from mailing again.
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url, token }) => {
      void dispatchVerificationEmail(
        user.id,
        user.email,
        url,
        token,
        userLocale(user),
      ).catch(logEmailFailure("verification"));
    },
  },

  socialProviders: {
    google: {
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      // Sign-in goes through Google's page; an accepted id token would let a stolen one make a fresh session.
      disableIdTokenSignIn: true,
    },
    facebook: {
      // The server must refuse it too, because email-match linking is unsafe for Facebook until #43 is resolved.
      enabled: !FACEBOOK_COMING_SOON,
      clientId: FACEBOOK_CLIENT_ID,
      clientSecret: FACEBOOK_CLIENT_SECRET,
      // Email is required: a login returning none fails and surfaces to the user.
    },
  },

  account: {
    // Keyed by BETTER_AUTH_SECRET; rotating it needs `secrets` with the old one kept, see AUTH.md.
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      // A trusted provider skips the email_verified claim when linking, so Google stays untrusted.
      trustedProviders: FACEBOOK_COMING_SOON ? [] : ["facebook"],
    },
  },

  hooks: {
    // Before the handler, because /reset-password consumes its token first, and a refusal would burn it.
    before: createAuthMiddleware(async (ctx) => {
      await guardSensitiveAction(ctx);
      assertProfileFieldsAllowed(ctx.path, ctx.body);

      const field = NEW_PASSWORD_FIELDS[ctx.path];
      const password: unknown = field ? ctx.body?.[field] : undefined;

      if (typeof password === "string")
        await assertPasswordAcceptable(password);

      return cancelledEmailChange(ctx);
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      if (
        ctx.path === "/change-password" &&
        !isAPIError(returned) &&
        returned &&
        typeof returned === "object" &&
        "user" in returned
      ) {
        notifyPasswordChanged(returned.user as { email: string });
      }

      await recordEndpointOutcome(ctx);
    }),
  },

  databaseHooks: {
    session: {
      create: {
        before: async (session, ctx) => {
          await refuseBreachedSignIn(
            session.userId,
            ctx,
            RESET_TOKEN_TTL_SECONDS,
          );

          const country = trustedCountry(ctx?.headers ?? ctx?.request?.headers);
          return { data: { ...session, country } };
        },
        after: async (session, ctx) => {
          await recordLastLogin(session);
          await recordSignIn(session, ctx);
        },
      },
      delete: {
        after: recordSignOut,
      },
    },
    account: {
      create: {
        // False makes better-auth answer that it could not link the account.
        before: async (account, ctx) =>
          (await isForeignIdentity(account, ctx)) ? false : undefined,
        after: recordIdentityLinked,
      },
      delete: {
        after: recordIdentityUnlinked,
      },
    },
    user: {
      create: {
        after: recordUserCreated,
      },
      update: {
        // Re-checks at apply time, closing the link-during-confirmation race the request-time guard leaves open.
        before: async (userData, ctx) => {
          const changingEmail = typeof userData.email === "string";
          // The link also works signed out, where only its token names the account.
          const userId =
            ctx?.context.session?.user.id ?? openedEmailChange(ctx)?.userId;

          if (
            changingEmail &&
            userId &&
            (await hasLinkedSocialAccount(userId))
          ) {
            const locale = userLocale(ctx?.context.session?.user);
            const t = createTranslator({
              locale,
              messages: await loadMessages(locale),
              namespace: "errors",
            });

            throw new APIError("BAD_REQUEST", {
              message: t("auth.changeEmailLinkedAccounts"),
            });
          }

          return { data: userData };
        },
        after: async (updatedUser, ctx) => {
          notifyEmailChanged(updatedUser, ctx);

          if (confirmedEmailChange(updatedUser, ctx)) {
            await endOldEmailAccess(
              updatedUser.id,
              ctx?.context.session?.session.id,
            );
            await recordSecurityEvent("user_email_changed", {
              userId: updatedUser.id,
              headers: ctx?.headers ?? ctx?.request?.headers,
            });
          }
        },
      },
    },
  },

  user: {
    additionalFields: {
      // Written by the client (input: true), so the validator rejects anything outside the five locales.
      locale: {
        type: "string",
        required: false,
        input: true,
        validator: { input: z.enum(LOCALES) },
      },
    },
    deleteUser: {
      enabled: true,
      beforeDelete: (deletedUser) =>
        eraseBackendAccount(deletedUser.id, signServerToken),
    },
    changeEmail: {
      enabled: true,
      // Sent to the CURRENT address to approve the change before it applies.
      sendChangeEmailConfirmation: async ({ user, newEmail, url, token }) => {
        // Awaited, so a password reset right after this request finds the marker and cancels the change.
        await markEmailChangeRequested(token);

        void emailService
          .sendChangeEmailConfirmation({
            to: user.email,
            locale: userLocale(user),
            url,
            token,
            newEmail,
          })
          .catch(logEmailFailure("change-email confirmation"));
      },
    },
  },

  // Only the HTTP router reads these, so our own routes, which carry the limits and checks, still call them in process.
  disabledPaths: [
    "/token",
    "/sign-up/email",
    "/change-email",
    // Nothing of ours calls these: one guesses passwords past the proof limit, the others hand out Google's tokens.
    "/verify-password",
    "/get-access-token",
    "/refresh-token",
    "/account-info",
  ],

  plugins: [
    jwt({
      // Only the backend proxy needs a token, and it asks for one; this would sign one into every session poll.
      disableSettingJwtHeader: true,
      jwks: {
        keyPairConfig: { alg: "ES256" },
        rotationInterval: SIGNING_KEY_ROTATION_SECONDS,
        gracePeriod: RETIRED_KEY_GRACE_SECONDS,
      },
      adapter: cachedSigningKeys(),
      jwt: {
        // Spring never asks whether the session still exists, so a revoked one keeps working until exp.
        expirationTime: `${BACKEND_TOKEN_TTL_MINUTES}m`,
        definePayload: ({ user, session }) => ({
          // The backend ties a push device to its session (PushController), so both end together.
          sid: session.id,
          email: user.email,
          name: user.name,
          image: user.image,
        }),
      },
    }),
    reauth(),
    nextCookies(), // must be last
  ],

  trustedOrigins: [appUrl()],
});
