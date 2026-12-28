import type pg from "pg";
import { watchSettings } from "../src/alerts/watch-settings.js";

export const WATCH_TABLES = `
  CREATE SCHEMA app;
  CREATE TABLE app.app_user (id uuid PRIMARY KEY, deleted_at timestamp);
  CREATE TABLE app.pinned_store (user_id uuid, store_name text);
  CREATE TABLE app.watchlist_item (user_id uuid, product_api_id text, deleted_at timestamp,
    watch_type text DEFAULT 'PERCENTAGE', threshold_value float8 DEFAULT 10)`;

/** The offer was calculated before a shopper changed their watch. */
export async function recordOffers(pool: pg.Pool) {
  await pool.query(`
    ${watchSettings("all")}
    INSERT INTO app.watch_state (user_id, product_key, settings_hash, on_offer)
    SELECT user_id, product_key, settings_hash, true FROM hashed
    ON CONFLICT (user_id, product_key) DO UPDATE SET settings_hash = excluded.settings_hash, on_offer = true`);
}
