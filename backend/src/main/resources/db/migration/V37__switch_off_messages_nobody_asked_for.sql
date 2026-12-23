-- Sign-up switched push and email on, which is not consent, so every account starts from off (owner, 2026-12-23, #942).
UPDATE app.app_user
SET notifications_push_enabled_at = NULL,
    notifications_email_enabled_at = NULL,
    newsletter_enabled_at = NULL
WHERE notifications_push_enabled_at IS NOT NULL
   OR notifications_email_enabled_at IS NOT NULL
   OR newsletter_enabled_at IS NOT NULL;
