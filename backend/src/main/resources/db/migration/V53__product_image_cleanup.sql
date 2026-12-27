-- Written with the change that drops a public product photo file, and retried until the file is gone.
CREATE TABLE app.product_image_cleanup (
    id uuid NOT NULL,
    file_key character varying(512) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT product_image_cleanup_pkey PRIMARY KEY (id)
);

CREATE INDEX idx_product_image_cleanup_created ON app.product_image_cleanup (created_at);
