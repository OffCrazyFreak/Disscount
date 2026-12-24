-- Push notifications (docs/PUSH.md): which devices get them, at what hour, what went out, and who asked for it.

-- One row per browser that gets push. Signing out or ending its session removes it; a session that only expired from
-- disuse leaves it for 90 days after the last visit (owner, 2026-12-24; PushDeviceCleanup).
CREATE TABLE app.push_subscription (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    -- Null once the session expired; its end is noted here, because whoever finds an expired session deletes it.
    session_id uuid,
    session_expires_at timestamp(6) without time zone,
    -- The browser maker's address for this device, and the keys that encrypt a message so only the device reads it.
    endpoint character varying(1024) NOT NULL,
    p256dh character varying(120) NOT NULL,
    auth character varying(40) NOT NULL,
    locale character varying(5) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    last_seen_at timestamp(6) without time zone NOT NULL,
    last_success_at timestamp(6) without time zone,
    -- Failures in a row, and since when; a success clears both.
    failures integer DEFAULT 0 NOT NULL,
    failing_since timestamp(6) without time zone,
    CONSTRAINT push_subscription_pkey PRIMARY KEY (id),
    CONSTRAINT uq_push_subscription_endpoint UNIQUE (endpoint),
    CONSTRAINT uq_push_subscription_session UNIQUE (session_id),
    CONSTRAINT fk_push_subscription_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

CREATE INDEX idx_push_subscription_user ON app.push_subscription (user_id);

-- At most one push per person and day: the sender inserts the row before it sends, so a crash cannot send twice.
CREATE TABLE app.push_message (
    user_id uuid NOT NULL,
    local_date date NOT NULL,
    claimed_at timestamp(6) without time zone NOT NULL,
    delivered integer DEFAULT 0 NOT NULL,
    failed integer DEFAULT 0 NOT NULL,
    CONSTRAINT push_message_pkey PRIMARY KEY (local_date, user_id),
    CONSTRAINT fk_push_message_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

CREATE INDEX idx_push_message_user ON app.push_message (user_id);

-- One switch for the whole account, null until the person chose; each browser still has to allow it (owner, 2026-12-24).
-- A person without a row has not chosen. The backend checks the hour, 8 to 21.
CREATE TABLE app.alert_settings (
    user_id uuid NOT NULL,
    push_on boolean,
    push_hour integer NOT NULL,
    CONSTRAINT alert_settings_pkey PRIMARY KEY (user_id),
    CONSTRAINT fk_alert_settings_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

-- Who asked for a message or turned it off, when, and which text was on screen. Never updated.
CREATE TABLE app.notification_choice (
    id uuid NOT NULL,
    user_id uuid NOT NULL,
    channel character varying(255) NOT NULL,
    turned_on boolean NOT NULL,
    occurred_at timestamp(6) without time zone NOT NULL,
    text_version character varying(20) NOT NULL,
    locale character varying(5) NOT NULL,
    source character varying(255) NOT NULL,
    CONSTRAINT notification_choice_pkey PRIMARY KEY (id),
    CONSTRAINT ck_notification_choice_channel CHECK (channel IN ('PUSH')),
    CONSTRAINT ck_notification_choice_source CHECK (source IN ('CARD', 'SETTINGS')),
    CONSTRAINT fk_notification_choice_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

CREATE INDEX idx_notification_choice_user ON app.notification_choice (user_id);
