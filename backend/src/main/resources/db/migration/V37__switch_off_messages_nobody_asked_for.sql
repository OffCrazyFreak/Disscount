-- Sign-up switched push and email on for everyone, which is not consent (GDPR Recital 32), and nothing has used them yet.
-- Every account starts again from off, the newsletter too, and turns on what it wants (owner, 2026-12-23, #942).
UPDATE app.app_user
SET notifications_push_enabled_at = NULL,
    notifications_email_enabled_at = NULL,
    newsletter_enabled_at = NULL
WHERE notifications_push_enabled_at IS NOT NULL
   OR notifications_email_enabled_at IS NOT NULL
   OR newsletter_enabled_at IS NOT NULL;
