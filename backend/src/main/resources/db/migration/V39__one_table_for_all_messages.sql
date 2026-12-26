-- Every message the bell, push and email show, one row while it is true (docs/WATCHLIST.md section 7).
CREATE TABLE app.notification (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    kind character varying(255) NOT NULL,
    -- What it is about: the product's main key, or the card's id and date.
    subject character varying(255) NOT NULL,
    data jsonb NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    -- When it last became news; null when it opened silently, and then it never counts as new and is never sent.
    news_at timestamp(6) without time zone,
    seen_at timestamp(6) without time zone,
    ended_at timestamp(6) without time zone,
    pushed_on date,
    CONSTRAINT notification_pkey PRIMARY KEY (id),
    CONSTRAINT ck_notification_kind CHECK (kind IN ('PRICE_DROP', 'CARD_EXPIRY')),
    CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

CREATE UNIQUE INDEX uq_notification_open ON app.notification (user_id, kind, subject) WHERE ended_at IS NULL;
CREATE INDEX idx_notification_user ON app.notification (user_id);

-- Nothing ever showed or sent these rows. The table itself goes in a later release, so a rollback still starts.
TRUNCATE app.price_alert;
