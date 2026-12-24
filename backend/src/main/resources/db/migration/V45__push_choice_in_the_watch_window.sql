-- The switch in the watch window has a text of its own, so a choice made there says so (docs/PUSH.md).
ALTER TABLE app.notification_choice DROP CONSTRAINT ck_notification_choice_source;
ALTER TABLE app.notification_choice
    ADD CONSTRAINT ck_notification_choice_source CHECK (source IN ('CARD', 'SETTINGS', 'WATCH_WINDOW'));
