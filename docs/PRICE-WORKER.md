# PingAI: Price worker

The price worker imports cijene.dev's daily price archives into PingAI's own database, so that search, sorting, history, offline prices and alerts can rest on data PingAI controls ([#774 price platform](https://github.com/OffCrazyFreak/Disscount/issues/774)). Step 1 of that plan made it notice, download and count each archive version; step 2 makes it keep every store's current price in a new `prices` schema in Postgres and write each day's changes to Cloudflare R2; step 3 (this state) hides implausible prices, records every row it leaves out, and holds a chain whose store codes change overnight. The backend reads the `prices` schema for the product page, a search by barcode, the location price ranges, the watchlist and list lookups; text search, price history, chains and stores still read the hosted cijene.dev API (section 9).

## 1. How it works

cijene.dev crawls the chains' price lists at about 9:00, 11:00, 15:00 and 20:00 and republishes that day's ZIP archive after every crawl that finds new data ([senko/cijene-api#126 when the daily archive is published](https://github.com/senko/cijene-api/issues/126)). `https://api.cijene.dev/v0/list` lists every archive with its `date`, `size` and `updated` time; a republished archive keeps its date and gets a new `updated` time. The worker treats each `(date, updated)` pair as one version.

```mermaid
flowchart LR
    Cron[supercronic, every 30 min 09:00 to 23:30] --> List[GET /v0/list]
    List --> New{version in prices.archive_version?}
    New -->|yes| Idle[log 'no new archive version']
    New -->|no| Download[download ZIP, resume on drops, unzip to /work]
    Download --> Catalog[upsert chains, stores, products in Postgres]
    Catalog --> Diff[DuckDB: the day's rows against the last known prices]
    Diff --> R2[(R2: the day's changes and rejected rows as Parquet)]
    R2 --> Apply[Postgres: one transaction for the whole day]
    Apply --> State[advance the disk copy of last known prices]
```

One run:

1. Takes a Postgres advisory lock that every writer of the `prices` schema shares (`worker/src/db/run-lock.ts`). While the barcode replay (section 2, Barcodes from before the first import) or another run holds it, the run logs that it is busy, sends no healthcheck ping and exits.
2. Reads the archive list and keeps the versions that `prices.archive_version` does not have, from the newest imported day up to today (Europe/Zagreb days), so a worker that was down for days imports every day it missed, oldest first (owner decision 2026-12-07, "Catch up + record skips"). Before the first import it takes today and yesterday, so the first morning run still picks up a version published after the last evening run.
3. Before each version, stops if the bucket already holds 8 GB, because R2 has no spending cap (`STORAGE_LIMIT_BYTES` in `worker/src/storage/r2.ts`); checked per version because a catch-up of several days grows the bucket during one run.
4. For each new version, oldest date first:
   1. Downloads the ZIP into a new folder `/work/<date>-<random>/`, checks its size against the list and that the list still names the same version, unzips it and counts each chain file's rows.
   2. Per chain: holds the chain for the day if its store codes look renumbered (section 2, Store codes that change overnight), adds new stores and products to Postgres (a chain's own product code keeps the product key and the name, brand, category, unit and quantity it was first seen with, as cijene.dev's import does; an empty one is filled from a later file) and loads the chain's price rows into DuckDB with integer ids and prices in cents. A store and product listed twice keeps its first row.
   3. Marks suspect prices across all chains (section 2, Suspect prices), compares the day with the last known prices (section 2) and uploads the changes and the rejected rows to R2.
   4. Writes the day to Postgres in one transaction: current prices, the change log, which chain files arrived (`prices.chain_day`) and the ledger row. Readers see either the old day or the new day, never half of it.
   5. Moves the disk copy of last known prices forward and deletes the folder.
5. Writes one `prices.import_run` row, also when every pending version failed, pings healthchecks.io's `pingai-prices-history` check unless another run held the lock (fail while any day between the first and the newest imported day never imported, also after a failed run), and then `pingai-prices-worker`.

A version that fails is logged, and the run then fails: it pings healthchecks.io's fail URL and exits non-zero, and the next half hour tries the failed version again. While a day that was never imported has failed fewer than 6 times (6 runs, about three hours while the cron runs, counted from `prices.import_run.failures`), newer days wait behind it; each failing day gets its own 6 runs, and a failing republish of a day already imported holds nothing back, so a flaky download or a short outage upstream costs no day. After that the newer days import, the failed day is skipped for good (section 2) and reported as a history gap, and the next day's diff compares against the last imported day, so only the net change shows (a price that went up on the skipped day and back down the next is never recorded). Before the first import nothing waits, since there is no history yet. Ids added for a version that failed are harmless; nothing else of it is kept. A run killed before it writes its `import_run` row (an out-of-memory kill) counts no failure, so newer days keep waiting until the day imports. A catch-up runs about 11 minutes per day and sends no ping until it ends, so give `pingai-prices-worker` a grace period of a few hours. `pingai-prices-history` notifies once when it turns red and stays red until the day is imported, which only the backfill in section 9 can do.

## 2. The day's diff

The worker keeps the last known value of every store price in a DuckDB file on its volume (`/work/state/prices.duckdb`), because Postgres keeps only what the app reads. Each version is compared with that copy, and only changed rows go to Postgres: about 0.6M to 0.8M of about 38M rows on a median day (price platform plan).

| Kind        | When                                                                                | Postgres                               | Change log (`prices.price_change`)                     |
| ----------- | ----------------------------------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------ |
| `new`       | a store and product the copy does not have                                          | inserted, `changed_on` = the data date | logged, unless the chain is seen for the first time    |
| `price`     | the price or the special price differs                                              | updated, `changed_on` = the data date  | logged with the old and the new price                  |
| `available` | only the availability flag differs                                                  | updated, `changed_on` kept             | not logged                                             |
| `detail`    | only the unit price, 30-day low, anchor price or its date, or the sale name differs | nothing (Postgres keeps none of these) | not logged; in the R2 history                          |
| `removed`   | missing for 7 days from a chain whose file is otherwise present                     | deleted                                | logged with an empty new price                         |
| `hidden`    | a shown price turns suspect                                                         | deleted                                | not logged                                             |
| `shown`     | a suspect price turns plausible                                                     | inserted, `changed_on` = the data date | logged against the last price users saw, if it differs |
| `dropped`   | a suspect price missing for 7 days                                                  | nothing (it was never there)           | not logged                                             |

- A chain missing from an archive is not compared at all, so its prices stay. A chain whose file has under half of its previous rows, or under 60% of its previous stores, is partial: nothing of it is removed that day. The store count catches Lidl's Sunday files, which on 2026-11-29 and 2026-12-06 kept 52% and 55% of the rows but 44 to 63 of 116 stores.
- `available` follows the chain's own flag (`1` or `0`, required by NN 101/2026); empty means the chain does not publish one. cijene.dev's API leaves out prices flagged unavailable unless asked, so readers must too. On 2026-12-06, 8.8M of 45.9M rows were flagged unavailable, most of them Plodine, Bipa, Trgovina Krk and Gavranović.
- Two versions of the same day: the change log keeps the day's first old price and its newest new one.
- After a crash between the Postgres commit and the disk copy, or a lost volume, the copy no longer names the version Postgres last committed, and the next run rebuilds it from Postgres. Postgres holds no detail columns, so the R2 history then marks every row's details as changed once. The rebuild also dates every row as last seen on its chain's newest imported day, so a price already missing for some days gets its 7 days again.
- A version older than the newest imported day is skipped: diffed against newer prices, it would overwrite them.

### Suspect prices

Some published prices are placeholders or mistakes: on 2026-12-07 Trgocentar listed 825 store prices at 0.09 EUR (a fabric softener normally 1.59), Roto 380 at 0.10 EUR, and Roto and Branka priced items at 0 that cost 2 to 3 EUR in their other stores. A price shown to users is the lower of the price and the special price, and it is suspect when it is (`worker/src/import/suspect.ts`):

- 0 or less (`zero_price`);
- under a tenth of the chain's own anchor price, when that is at least 1 EUR (`anchor_ratio`);
- under a third of the median for the same chain product across at least 3 of the chain's stores, or of the median of the chain medians when at least 3 different chains sell the same product key in at least 3 stores each (`median_ratio`). Medians use available prices above 0, so a price the chain marks unavailable is not judged against them.

A price the chain declares as a sale is trusted: one with a `special_sale_type` (Studenac's "Sellout - rasprodaja", Konzum's "Akcijska prodaja") or a special price. The archive fills the special price only on sale rows (on 2026-12-08 at most 35% of a chain's rows, and equal to the price at every chain but Zoocity and Eurospin), and Spar, Pivac, Tommy, Lidl, KTC and Boso mark their sales only that way; Spar stopped sending a sale type on 2026-11-25. A declared sale at 0.01 EUR or less is still hidden (`cent_sale`): Konzum lists 48 products, such as Easter egg decorations and a 7.99 EUR lantern, as a sale at 0.01 in 378 stores, unchanged for 22 days, and gives the same 0.01 to bags and flyers it does not sell. A special price of 0 means no special: KTC and Eurospin sent 0.00 for "none" on about 520,000 rows a day until 2026-11-17.

Medians are judged against fair peers. A chain's file is weak when it is missing or holds under 85% of its median day over the last 7 days (`worker/src/import/peer-medians.ts`); for up to 3 days its medians then come from its last full day, kept in the disk copy's `peer_median` table. Over 2026-11-17 to 2026-12-08, 9,114 store prices went hidden, shown and hidden again, 81% with their own price unchanged, because a peer chain's file was missing or half full; carrying the medians removes 88% of that.

A suspect price is kept out of Postgres, so the app never shows it, counts it as cheapest or alerts on it; the disk copy keeps it, so it is shown again as soon as the chain publishes a plausible one, and the change log then compares it with the last price users saw. The owner chose this on 2026-12-07 ("Hide, also note all such errors ...") and the rules ("Median and anchor"). Left out on purpose, after measuring the 2026-12-07 archive: a 5-cent floor (45,704 store prices of 1 to 4 cents, almost all real bags, gloves and shop supplies), a cap of 5,000 EUR (Metro's fridges and Roto's champagne are real) and a ten-times-above rule (it fires on cases sold as one unit). Real deep markdowns of near-expiry food in one store can be hidden too, which is the accepted cost.

The first real import (2026-12-08, 35 chains) hid 97,830 store prices, and an audit of all of them changed the rules the same day. 49,744 were sales the chains declared: Studenac's own price list tags its 0.79 Dorina keks (anchor 2.55) and its flat 0.50, 0.10 and 0.05 EUR household items as "Sellout - rasprodaja". 18,734 were prices marked unavailable, judged against medians that leave unavailable stores out (Plodine's Lopta Rachael at 1.49 in 144 such stores against 7.96 in 3). Chains with 1 or 2 stores set the cross-chain median (three single shops at 150 to 193 EUR hid a Philips vacuum Plodine sells at 42.59 in 81 stores). The owner chose "Trust declared sales". A 29-day study the same day (cijene.dev archives 2026-11-10 to 2026-12-08, six checks) found declared sales behave like real ones (Konzum's go back up when they end, dm's clearance items leave the range, 50 products matched the chains' own lists), led to the 0.01 guard ("Hide them"), the special price as a sale mark ("Count it as declared") and the carried medians ("Keep last median 3 days"). On 2026-12-08 the rules hide 32,637 store prices: 14,843 by median, 7,874 by anchor, 7,081 zero and 2,839 at 0.01. The anchor is the legal base price (the price on 2025-05-02 for food and household goods, 2026-09-10 for the rest, NN 132/2026), not the lowest price of the last 30 days, so the anchor rule catches placeholders and decimal slips rather than fake discounts.

Every row the day leaves out goes to `rejects/v1/<date>/<updated>.parquet` in R2 with its chain, store code, product code, reason, price, special price, anchor price and the median it was held against. The reasons besides the three above are `duplicate_conflict` (a second row for the same store and product that disagrees with the kept first row on price, special, 30-day or anchor price; identical duplicates are not listed), `cent_sale`, `no_price` and `unknown_code` (a product or store the catalog has no row for). The file is the record of each chain's publishing errors that an idea on board 8 would show to DZS and the State Inspectorate.

### Store codes that change overnight

On 2026-11-28 Trgovina Krk replaced its 14 address-name store codes (`dubasljanska_80_malinska`) with numbers, and on 2026-11-18 Vrutak did the same for one day and went back. No chain renumbered its product codes in the 60 days checked (2026-10-08 to 2026-12-07). Taken at face value, every store would show up twice for a week, until the old ones are delisted.

So when under half of a chain's stores from its last imported day appear and most of the day's store codes are new (`worker/src/import/store-codes.ts`), the chain is held: it is left out of that day, as if its file were missing, and its codes are remembered in the disk copy. If a later day brings mostly the same new codes, each old store takes its new code when exactly one old and one new store share an address and city (accents, case and punctuation ignored), so its prices and history carry on under the same store id, and the links are logged. An old store with no match is delisted after 7 days as usual. If the old codes come back instead, the hold is dropped, and a hold whose codes keep changing ends after a week, after which the chain imports as published. Only codes the chain never used count as new, so two partial files with different known stores are not held. A held chain's rows are not listed in the rejects file; the hold and each link are logged. The owner chose this on 2026-12-07 ("Hold, then map").

### Barcodes from before the first import

cijene.dev's database links each chain product code to the first barcode it ever saw and never changes that link ([`service/db/import.py`, lines 129 to 134](https://github.com/senko/cijene-api/blob/4796994343c1ab6dc45bda9d288d1dc16836e983/service/db/import.py#L129-L134); [senko/cijene-api#119](https://github.com/senko/cijene-api/issues/119) measures it). The app's product pages, watchlists and lists use those links, so our import keeps the same rule. A database that starts importing today would link every code to today's barcode, which differs where a chain changed barcodes: on 2026-12-07 that was Kaufland's Sensodyne Repair & Protect (5054563103789 until February 2026), Nivea gel at Konzum, Kaufland and Plodine (42246534 until mid 2026) and 8,830 Roto products, whose file has had no barcodes since 2026-11-19.

`node dist/seed-first-barcodes.js` fixes that once per environment. It reads only each chain's `products.csv` from every archive older than the first imported day (HTTP range requests on the public ZIPs, `worker/src/archive/remote-zip.ts`), keeps each code's first row in `/work/replay/replay.duckdb`, and then in one Postgres transaction relinks known chain products to their first barcode and first name, brand, category, unit and quantity, adds codes only history knows, moves first-seen dates back and deletes product keys nothing uses any more. Prices hang off chain product ids, which do not change, so they follow the new links at once. The owner chose this on 2026-12-07 ("Match hosted now, but note the issue"); the stale links it keeps are #803 (a product shows at fewer stores after a chain changes its barcode).

- Measured on 2026-12-07 from a home connection: the 570 archives from 2025-05-15 to 2026-12-05 took about 25 minutes and gave 1,037,771 chain product codes of 35 chains in a 170 MB file; the process stayed near 340 MB in samples (no exact peak).
- On dev on 2026-12-07 it took 40 minutes for the same 570 archives, after two imported days: it added 1 chain and 190,846 codes only history knows, updated 846,924 chain products (most of them only got an earlier first-seen date), made 89,427 product keys and deleted 15,042 that nothing used any more.
- It waits for the run lock, so a scheduled run in progress finishes first, and runs during the replay skip.
- A stopped replay resumes at the first day it has not finished; `/work/replay` is deleted after a successful apply.
- On a new environment run it before the first import: with no imported day it replays every archive before today, and the R2 history then carries the replayed keys from its first file. On dev it ran after two imported days, so the `product_key` column of the history files of 2026-12-06 and 2026-12-07 holds the earlier links; the chain and product code columns in them are right.
- Run it again after a restore, because the restored database starts empty.

## 3. Where the data lives

### Postgres, schema `prices` (`backend/src/main/resources/db/migration/V15__prices_schema.sql`)

| Table             | What it holds                                                                                                                                |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `chain`           | one row per chain folder in the archive                                                                                                      |
| `store`           | a chain's store code and its address fields; a store that has prices but no `stores.csv` row gets a bare row                                 |
| `product`         | the app's product key: the barcode without leading zeros, or `<chain>:<code>` without a usable barcode                                       |
| `chain_product`   | a chain's product code, the product key and the name, brand, category, unit and quantity it was first seen with, and its last listed barcode |
| `current_price`   | price and special price in cents, availability and the date the price last changed, per chain product and store                              |
| `price_change`    | 90 days of per-store changes in monthly partitions, kept by `prices.keep_price_change_partitions(date)`                                      |
| `chain_day`       | per chain and data date: the archive version and how many price rows and stores it had                                                       |
| `archive_version` | the ledger: every imported version with its size, ETag and per-chain file counts                                                             |
| `import_run`      | every run that found new versions, with the versions it imported and the ones that failed                                                    |

`current_price` has fillfactor 85 and an index led by store without prices in it, so daily updates stay heap-only (price platform plan, Storage). It has no foreign keys: the worker takes both ids from the tables above, and a check per row made a first load of 13M rows run for more than 8 minutes in a 512 MB Postgres (measured 2026-12-07).

The `disscount_worker` login reads and writes `prices` and nothing else; Spring's login may only read it (`db/database-roles.sql`, [INFRASTRUCTURE.md, Database roles](INFRASTRUCTURE.md#database-roles)). Only the migrator owns the change log, so the worker adds and drops its monthly partitions through the function, which runs as the migrator.

### R2

| Key                                        | What it holds                                                                                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `changes/v1/<date>/<updated, UTC>.parquet` | one version's changes with every price column and the chain, store, product code and product key that name them, sorted by product key and store, zstd |

The first import of a chain writes all its rows, which makes the first file a full snapshot. This is the per-store history past Postgres's 90 days. Step 1's JSON ledger and run records (`ledger/v1/`, `runs/v1/`) are no longer written; the copies already in the dev bucket can be deleted.

## 4. Automatic vs manual

| What                                  | Automatic                                                                                                                                                                                                                                                                                             | Manual                                                                                                                                                                                             |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checking for new archive versions     | every 30 minutes from 09:00 to 23:30 Zagreb time                                                                                                                                                                                                                                                      | `docker compose -f docker-compose.images.yml --profile prices run --rm worker node dist/main.js` from the environment's compose folder runs one at once                                            |
| The `prices` schema                   | Flyway makes it on the deploy that brings it                                                                                                                                                                                                                                                          | run `db/database-roles.sql` once afterwards with `WORKER_PASSWORD`, then set `WORKER_DB_USERNAME=disscount_worker` and `WORKER_DB_PASSWORD` in Dokploy; blank falls back to the database owner     |
| Barcodes from before the first import |                                                                                                                                                                                                                                                                                                       | once per environment, before its first import: `docker compose -f docker-compose.images.yml --profile prices run --rm worker node dist/seed-first-barcodes.js` from the compose folder (section 2) |
| Turning it on                         |                                                                                                                                                                                                                                                                                                       | a token scoped to the environment's bucket (`pingai-prices` or `pingai-prices-dev`), the four `PRICES_R2_*` variables, and `prices` in `COMPOSE_PROFILES`                                          |
| Cleaning up                           | each import deletes its own folder, also when it fails; a run first deletes import folders older than 6 hours                                                                                                                                                                                         | none; the disk copy in `/work/state` is never cleaned up                                                                                                                                           |
| Alerting                              | healthchecks.io gets a success or fail ping per run (check `pingai-prices-worker`, made on its first ping), and a second check, `pingai-prices-history`, gets a fail ping while any day between the first and the newest imported day never imported, so a skipped day stays red until it is repaired | set the check's schedule in healthchecks.io to match the cron, so a run that never happens alerts too                                                                                              |

## 5. Key files

| Path                                                             | Role                                                                                                                                                                                                 |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `worker/`                                                        | a standalone pnpm project next to `frontend/` and `backend/`, with its own lockfile, Dockerfile and `pnpm check`                                                                                     |
| `worker/src/import/`                                             | the import of one version: catalog, day, diff, history, apply, the disk copy and its rebuild                                                                                                         |
| `worker/src/seed/`, `worker/src/seed-first-barcodes.ts`          | the one-off replay of older archives' barcodes (section 2)                                                                                                                                           |
| `worker/src/import/product-key.ts`                               | the product key rules, checked against `contracts/barcode-vectors.json` like the backend and the frontend                                                                                            |
| `contracts/barcode-vectors.json`                                 | the shared barcode cases that `CanonicalBarcode`, `canonicalProductId` and `productKey` all pass                                                                                                     |
| `backend/src/main/resources/db/migration/V15__prices_schema.sql` | the schema; the worker's tests run this same file in their Postgres                                                                                                                                  |
| `worker/test/fixtures/day1`, `day2`                              | two days of two chains, zipped by the tests; they cover a repeated row, a store without a `stores.csv` row, a chain without `products.csv`, a price change, an availability change and a missing row |

## 6. Config and env vars

All are runtime variables of the `worker` service, set in Dokploy per environment and listed in `.env.example`.

| Var                                                      | Notes                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `PRICES_R2_ENDPOINT`                                     | `https://<account id>.eu.r2.cloudflarestorage.com`; the bucket is in the EU jurisdiction |
| `PRICES_R2_BUCKET`                                       | one bucket per environment, holding only price data                                      |
| `PRICES_R2_ACCESS_KEY_ID`, `PRICES_R2_SECRET_ACCESS_KEY` | an Account API token scoped to that one bucket, Object Read & Write                      |
| `WORKER_DB_USERNAME`, `WORKER_DB_PASSWORD`               | the `disscount_worker` login; the compose files pass them as `PGUSER` and `PGPASSWORD`   |
| `BACKUP_HEALTHCHECKS_PING_KEY`                           | reused from the backup sidecar, the same healthchecks.io project; blank sends no pings   |

The `worker` service runs only when `COMPOSE_PROFILES` includes `prices`. All four `PRICES_R2_*` blank also turns the worker off: each run logs `prices storage off` and exits 0. A partial set fails every run, so the worker is never half configured. The worker's database sessions run without parallel query and with `work_mem` 64 MB, because the db container keeps Docker's 64 MB of shared memory, which parallel plans outgrow.

## 7. Libraries

- `@duckdb/node-api`: an in-process DuckDB that reads the CSV files directly and holds the disk copy of last known prices. Its 2.0 release notes call bugs "a near certainty", so the version is pinned exactly.
- `pg` and `pg-copy-streams`: Postgres, with `COPY` for the staged rows and the maps of codes to ids.
- `@aws-sdk/client-s3`: R2 through its S3 API, with checksums set to `WHEN_REQUIRED`, because R2 rejects the SDK's default checksum trailers.
- `unzip` (Info-ZIP, from the Debian image) and supercronic, as in step 1.
- Tests only: `@testcontainers/postgresql` starts a real Postgres 17 for the import tests.

## 8. Gotchas

- **The cleanup must never touch `/work/state`.** Its folder's modification time does not change when the DuckDB file is rewritten, so an age rule would delete it after 6 hours and force a rebuild on every run. The cleanup only matches import folders named `<date>-<random>`; a test covers it.
- **Memory, time and disk, measured on the server on 2026-12-07** with the full archives of 2026-12-06 and 2026-12-07, a throwaway Postgres capped at 512 MB like the real one, and DuckDB capped at 384 MB:
  - The first import of 45.1M rows took 47 minutes: 7.5 for the catalog and the diff, the rest for writing every row to Postgres. It happens once per environment.
  - The next day, with 1.37M changes (390k prices, 971k rows of 7 chains seen for the first time, 6k availability, 6k details), took 11 minutes: 8.5 for the catalog and the diff, 3 for the Postgres transaction.
  - The worker container peaked at 970 MiB, which is why its limit is 1536m; Postgres stayed under 100 MiB.
  - Postgres then held 46.0M current prices in 3.8 GB (4.1 GB for the database) and 718k logged changes; the disk copy in `/work/state` was 1.8 GB, next to about 2 GB per import folder at its peak.
  - The backups dump the `prices` tables without their rows (`--exclude-table-data='prices.*'` in `backup-job` and the pre-deploy dump), because the worker refills them from the archives and a 4 GB dump would not fit the hourly schedule ([BACKUPS.md](BACKUPS.md)).
  - After a restore the schema is empty, so run the barcode replay (section 2, Barcodes from before the first import) first; the next run then imports yesterday's and today's archives as a first load (about 47 minutes). A chain missing from both of them has no prices until it returns. The last 90 days of `price_change` are gone from Postgres but stay in the R2 history, which nothing loads back yet.
  - A restore also gives stores and products new ids. Nothing outside Postgres stores those ids yet: the R2 history names them by chain code and product key. Before anything does (offline packs, saved lists), the catalog tables must be dumped with their rows.
- **Lidl lists one product code several times per store with different unit prices** (pack variants under one code; Nescafe 2u1 code 5074 has 19.29, 21.36 and 37.38 EUR/kg at one 2.99 shelf price, 36 rows per store). About 9,800 store and product pairs a day disagree only on unit price; such a pair keeps no unit price (owner, 2026-12-08: "No unit price"), because the first copy changed from day to day for 47% of them, and they are not listed as duplicate conflicts.
- **Metro lists a unit price of 29,625,000.00 euros** (store S11, product 278159, kitchen equipment with a quantity of 1 g, on 2026-12-06 and 2026-12-07), too large for an integer of cents. Such a value becomes empty instead of failing the whole day; a row whose own price is too large is left out.
- **Every CSV is read with its format set: comma, double quotes.** DuckDB otherwise guesses the format from the first 20,480 lines. On 2026-12-08 Jadranka trgovina listed a product code with commas (`15X15, 20X20, 30X30CM`) past that sample, the guess said "no quotes", and the day failed until the format was fixed.
- **A dropped download resumes only with the ETag**, and a complete file is not asked for again once its ETag is known, because asking for the rest of it answers 416.
- **A first archive can come before 11:00.** On 2026-12-06 the first version appeared at 10:13 with 26 of 31 chains, and Lidl had prices for 63 stores against 116 the day before. The partial-file rule keeps such a version from delisting anything.

The tests cover the version rule, Zagreb dates, the settings, a resumed download, the product keys against the shared cases, a quoted comma past the CSV sample, and whole imports into a real Postgres: a first day, only changes the next day, delisting after 7 days and not from a partial file (by rows or by stores), suspect prices hidden and listed as rejected and shown again once plausible, a declared sale and an unavailable price not judged, a chain with under 3 stores not counted toward the cross-chain median, a declared sale at 0.01 hidden, a special price trusted as a sale and a 0.00 special ignored, a missing chain's medians carried for 3 days and then dropped, no unit price where copies disagree, a price far under the median of other chains, a price shown again logged against the last one users saw, one chain's several codes for a barcode not counted as several chains, a chain with replaced store codes held and then linked by address, partial files with known stores not held, a one-day code change dropped, a rebuild after the disk copy is lost, a failed version next to a good one, a republished archive, a run skipped behind the lock, and the barcode replay (a relinked code that keeps its link through the next import, a code only history knows, a key too long to use, and a resumed replay that changes nothing). They do not talk to R2 itself.

## 9. Future improvements & TODOs

- The backend's `/v1/offers` and `/v1/products/{key}` read the `prices` schema for the product page, the location price ranges, the watchlist and list lookups ([PRODUCTS.md](PRODUCTS.md)); text search, price history, chains and stores still read the hosted API until their steps (a typed barcode is looked up like a product page). Before the switch its answers matched the hosted API: on 2026-12-07, after the barcode replay on dev, 31,162 of 31,165 store prices for 150 barcodes sold by at least 3 chains matched `/v1/prices` exactly, with no price differences; 3 rows (2 Boso stores, 1 NTL store) were only ours. Before the replay, 60 barcodes matched 16,905 of 17,631 store prices, and the rest differed only by barcode links, the 3 Spar price differences included (a replaced Spar product still listed under the same barcode, senko/cijene-api#119).
- A day skipped for good (see `pingai-prices-history` and the `price history is missing days` log line) can only be repaired by the archive backfill planned in #774 (price platform), step 4; until then its check stays red.
- Store and product lists are not written to R2 when they change yet.
- Merge each month's daily Parquet files into one file.
- Production gets the worker only when it moves to `docker-compose.images.yml` ([#74 Docker builds moved off the VPS](https://github.com/OffCrazyFreak/Disscount/issues/74)).
