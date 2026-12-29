-- Only one historical load can precede this database's first live import.
CREATE TABLE prices.history_upload (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    fingerprint text NOT NULL,
    uploaded text[] NOT NULL DEFAULT '{}',
    completed_at timestamptz
);
