-- better-auth sets expires_at only on keys it creates, so a key made before rotation was configured would sign forever.
UPDATE "auth"."jwks" SET "expires_at" = "created_at" + interval '90 days' WHERE "expires_at" IS NULL;
