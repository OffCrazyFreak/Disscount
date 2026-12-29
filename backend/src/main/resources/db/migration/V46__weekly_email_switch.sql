-- The weekly email (#942): a switch and a day beside push's, null and Saturday until the person chooses (owner, 2026-12-24).
-- app_user.notifications_email_enabled_at, which V37 cleared, is no longer the switch.
ALTER TABLE app.alert_settings
    ADD COLUMN email_on boolean,
    -- 1 is Monday, 7 is Sunday.
    ADD COLUMN email_day integer DEFAULT 6 NOT NULL;

-- A choice about email can also come from the link in one, or from the address no longer taking mail.
ALTER TABLE app.notification_choice DROP CONSTRAINT ck_notification_choice_channel;
ALTER TABLE app.notification_choice DROP CONSTRAINT ck_notification_choice_source;
ALTER TABLE app.notification_choice
    ADD CONSTRAINT ck_notification_choice_channel CHECK (channel IN ('PUSH', 'EMAIL')),
    ADD CONSTRAINT ck_notification_choice_source
        CHECK (source IN ('CARD', 'SETTINGS', 'WATCH_WINDOW', 'EMAIL_LINK', 'BOUNCE'));
