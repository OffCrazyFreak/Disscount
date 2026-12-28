-- A late send covers news only up to the scheduled evening. Older senders included news up to the claim.
ALTER TABLE app.email_message ADD COLUMN news_until timestamp(6) without time zone;
