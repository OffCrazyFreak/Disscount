-- better-auth sets expires_at only on keys it creates; a day's floor keeps an old key listed while cached copies still sign.
UPDATE "auth"."jwks" SET "expires_at" = greatest("created_at" + interval '90 days', now() + interval '1 day') WHERE "expires_at" IS NULL;
