-- The date of each outside register the worker last read, which its licence asks to show; DGU's Open Licence asks for the
-- date of the data's last change next to the source (issue #869 follow-up).
CREATE TABLE prices.store_source (
    source text PRIMARY KEY,
    data_date date NOT NULL,
    read_at timestamptz NOT NULL
);
