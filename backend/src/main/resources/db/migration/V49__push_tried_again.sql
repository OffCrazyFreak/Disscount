-- A push that a push service could not take is tried again an hour later (docs/PUSH.md).

-- Whether the news of that day was given back, because nobody's device took it and one still may.
ALTER TABLE app.push_message ADD COLUMN is_held boolean DEFAULT false NOT NULL;

-- The devices already counted as failed that day, so many tries of one day are one failure.
ALTER TABLE app.push_message ADD COLUMN failed_devices uuid[] DEFAULT '{}' NOT NULL;
