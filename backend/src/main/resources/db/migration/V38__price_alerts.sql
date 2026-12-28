-- Price alerts: the worker finds them after each import and the backend shows them (docs/WATCHLIST.md).
-- One row per person and product, so a later run can tell a new offer from one that was already running.
CREATE TABLE app.watch_state (
    user_id uuid NOT NULL,
    product_key character varying(255) NOT NULL,
    best_cents integer,
    best_chain character varying(50),
    lowest_cents integer,
    -- The middle of the last 30 days' best prices; null under 14 days of prices, and then nothing counts as an offer.
    usual_cents integer,
    on_offer boolean NOT NULL,
    last_alert_cents integer,
    last_alert_on date,
    -- The rules and shops it was worked out with; when they change, the row starts again without an alert.
    settings_hash character varying(64) NOT NULL,
    CONSTRAINT watch_state_pkey PRIMARY KEY (user_id, product_key),
    CONSTRAINT fk_watch_state_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

-- The name and size are copied, so an old alert still reads right after the product changes. Kept 90 days.
CREATE TABLE app.price_alert (
    id uuid NOT NULL DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    product_key character varying(255) NOT NULL,
    product_name text NOT NULL,
    size_amount numeric(14, 6),
    size_unit character varying(8),
    -- Every chain where a rule is true, cheapest first.
    chains character varying(50)[] NOT NULL,
    price_cents integer NOT NULL,
    lowest_cents integer NOT NULL,
    usual_cents integer NOT NULL,
    declared_sale boolean NOT NULL,
    price_date date NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    seen_at timestamp(6) without time zone,
    CONSTRAINT price_alert_pkey PRIMARY KEY (id),
    CONSTRAINT uq_price_alert_user_product_day UNIQUE (user_id, product_key, price_date),
    CONSTRAINT fk_price_alert_user FOREIGN KEY (user_id) REFERENCES app.app_user (id)
);

-- One row per price version worked through, so a run knows whether there is anything new.
CREATE TABLE app.alert_run (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    data_date date NOT NULL,
    version_updated timestamp(6) with time zone NOT NULL,
    watches integer NOT NULL,
    alerts integer NOT NULL,
    finished_at timestamp(6) with time zone NOT NULL DEFAULT now(),
    CONSTRAINT uq_alert_run_version UNIQUE (data_date, version_updated)
);
