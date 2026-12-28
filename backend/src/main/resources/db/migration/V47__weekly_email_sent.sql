-- The day the switch was last turned on or the day last changed, so an email never comes for a day that was over by then.
ALTER TABLE app.alert_settings ADD COLUMN email_since date;

-- Whoever turned it on again from an email's link before this column existed.
UPDATE app.alert_settings SET email_since = current_date WHERE email_on;

-- At most one email per person and week, named by its Monday: the sender inserts the row before it sends, so a crash cannot send twice.
CREATE TABLE app.email_message (
    user_id uuid NOT NULL,
    week_start date NOT NULL,
    claimed_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT email_message_pkey PRIMARY KEY (week_start, user_id),
    CONSTRAINT fk_email_message_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

CREATE INDEX idx_email_message_user ON app.email_message (user_id);
