# PingAI: Price worker

The price worker is the first piece of PingAI's own price data. Today the app reads every price from the hosted cijene.dev API; the plan is to import cijene.dev's daily archives ourselves, so that search, sorting, history, offline prices and alerts rest on data PingAI controls ([#774 price platform](https://github.com/OffCrazyFreak/Disscount/issues/774)). This document covers what the worker does so far (step 1 of that plan): it notices each new version of the daily archive, downloads it, checks which chain files arrived and how many rows each has, and records that in a ledger in Cloudflare R2. It writes no prices anywhere yet, and nothing in the app reads from it.

## 1. How it works

cijene.dev crawls the chains' price lists at about 9:00, 11:00, 15:00 and 20:00 and republishes that day's ZIP archive after every crawl that finds new data ([senko/cijene-api#126 when the daily archive is published](https://github.com/senko/cijene-api/issues/126)). `https://api.cijene.dev/v0/list` lists every archive with its `date`, `size` and `updated` time, and a republished archive keeps its date and gets a new `updated` time. The worker treats each `(date, updated)` pair as one version.

```mermaid
flowchart LR
    Cron[supercronic, every 30 min 09:00 to 23:30] --> Run[node dist/main.js]
    Run --> List[GET /v0/list]
    List --> Ledger{version already in the ledger?}
    Ledger -->|yes| Idle[log 'no new archive version']
    Ledger -->|no| Download[download ZIP, resume on drops]
    Download --> Unzip[unzip to /work]
    Unzip --> Count[DuckDB counts rows per chain file]
    Count --> R2[(R2: ledger entry + run record)]
```

One run:

1. Reads the archive list and keeps the versions of today and yesterday (Europe/Zagreb days) that have no ledger entry. Yesterday is included so the first morning run still picks up a version published after the last evening run.
2. Stops if the bucket already holds 8 GB, because R2 has no spending cap (`STORAGE_LIMIT_BYTES` in `worker/src/storage/r2.ts`).
3. For each new version, oldest date first: downloads the ZIP into a new folder `/work/<date>-<random>/`, checks that its size matches the list and that the list still names the same version (a republish of the same size would otherwise pass), unzips it, counts the rows of each chain's `stores.csv`, `products.csv` and `prices.csv` with DuckDB, writes the ledger entry, and deletes the folder.
4. Writes one run record, also when every pending version failed (not when the storage limit stopped the run before any import), and pings healthchecks.io.

A run that finds nothing new writes nothing to R2. A version that fails (a broken download, an archive republished while it downloaded, a bad ZIP) is logged and skipped, the other new versions are still imported, and the run then fails: it pings healthchecks.io's fail URL and exits non-zero, and the next half hour tries the failed version again. Settings the worker refuses fail the run the same way. A download that drops midway is retried up to 5 times, resuming where it stopped; an archive whose size no longer matches the list is not retried, because it was republished and the next run sees the new version.

### What lands in R2

| Key                                                           | What it holds                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ledger/v1/<date>/<updated as a UTC instant, no colons>.json` | One archive version: date, updated time, size, the download's ETag, when it was imported, and per chain the row count of each file (`null` when the file was missing), how many stores have prices, and how many price rows repeat a store and product pair already listed |
| `runs/v1/<date>/<start time>.json`                            | One run that found new versions: start and end time, the versions it imported and the ones that failed                                                                                                                                                                     |

The repeated rows are counted because Lidl lists about two thirds of its rows twice ([senko/cijene-api#120 repeated price rows](https://github.com/senko/cijene-api/issues/120)); upstream calls them a symptom of one product code having several barcodes (senko/cijene-api#119 cross-chain matching by EAN), and the archive's price file has no barcode column to tell them apart, so a later step keeps the first row.

## 2. Automatic vs manual

| What                              | Automatic                                                                                                                                      | Manual                                                                                                                                                                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Checking for new archive versions | every 30 minutes from 09:00 to 23:30 Zagreb time                                                                                               | `docker compose -f docker-compose.images.yml run --rm worker node dist/main.js` from the environment's compose folder runs one at once (with `--profile prices`); it uses its own folders, so it can run next to a scheduled run, though both may then import the same version and write the same ledger entry |
| Building and deploying the image  | CI builds `pingai-worker` and moves the environment's tag with the other images                                                                | the first push to `dev` creates a private GHCR package, which the owner makes public once, like `pingai-flyway`, before turning the worker on ([INFRASTRUCTURE.md §10.3](INFRASTRUCTURE.md#103-backend-tables-and-flyway))                                                                                     |
| Turning it on                     |                                                                                                                                                | after the package is public, the owner creates a token scoped to the environment's bucket (`pingai-prices` or `pingai-prices-dev`, both made on 2026-12-06), sets the four `PRICES_R2_*` variables in Dokploy and adds `prices` to `COMPOSE_PROFILES`                                                          |
| Cleaning up downloads             | each import deletes its own folder, also when it fails; a run first deletes folders older than 6 hours, which only a crashed run leaves behind |                                                                                                                                                                                                                                                                                                                |
| Alerting                          | healthchecks.io gets a success or fail ping per run (check `pingai-prices-worker`, made on its first ping)                                     | set the check's schedule in healthchecks.io to match the cron, so a run that never happens alerts too                                                                                                                                                                                                          |

## 3. Key files

| Path                                              | Role                                                                                                                 |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `worker/`                                         | A standalone pnpm project next to `frontend/` and `backend/`, with its own lockfile, Dockerfile and `pnpm check`     |
| `worker/crontab`                                  | The schedule supercronic runs, in Europe/Zagreb time                                                                 |
| `worker/src/run.ts`                               | One run: which versions are new, the storage limit, and the per-version import                                       |
| `worker/src/ledger.ts`                            | Ledger keys and the rule for "new version"                                                                           |
| `worker/src/archive/inspect.ts`                   | The DuckDB row counts per chain file                                                                                 |
| `worker/test/fixtures/archive.zip`                | A two-chain archive the run test imports; chain `beta` has no `products.csv` and chain `alpha` repeats one price row |
| `docker-compose.images.yml`, `docker-compose.yml` | The `worker` service; locally it sits behind the `worker` profile                                                    |
| `.github/workflows/ci.yml`                        | The `Worker checks` job, the `worker` entry of the image matrix                                                      |
| `.github/actions/dokploy-deploy/deploy.sh`        | Moves the `worker` tag with the others, and skips it for commits from before the worker existed                      |

## 4. Config and env vars

All are runtime variables of the `worker` service, set in Dokploy per environment and listed in `.env.example`.

| Var                                                      | Notes                                                                                    |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `PRICES_R2_ENDPOINT`                                     | `https://<account id>.eu.r2.cloudflarestorage.com`; the bucket is in the EU jurisdiction |
| `PRICES_R2_BUCKET`                                       | One bucket per environment, holding only price data                                      |
| `PRICES_R2_ACCESS_KEY_ID`, `PRICES_R2_SECRET_ACCESS_KEY` | An Account API token scoped to that one bucket, Object Read & Write                      |
| `BACKUP_HEALTHCHECKS_PING_KEY`                           | Reused from the backup sidecar, the same healthchecks.io project; blank sends no pings   |

The `worker` service runs only when `COMPOSE_PROFILES` includes `prices`, so no deploy pulls its image before the package is public; without the profile Compose neither pulls nor starts it. All four `PRICES_R2_*` blank also turns the worker off: each run logs `prices storage off` and exits 0, which is how dev, local and the CI image check run. A partial set fails every run, so the worker is never half configured. The variables are plain environment values with a blank default rather than Compose secrets like the backup's, because Compose refuses to deploy the whole stack when a secret's variable is missing, and environments that never set these must keep deploying.

## 5. Libraries

- `@duckdb/node-api`: an in-process DuckDB that reads the CSV files directly; it counts 5.3M Konzum rows in about 1.8 s. Its 2.0 release notes call bugs "a near certainty", so the version is pinned exactly.
- `@aws-sdk/client-s3`: talks to R2 through its S3 API. Checksums are set to `WHEN_REQUIRED`, because R2 rejects the SDK's default checksum trailers.
- `unzip` (Info-ZIP, from the Debian image): extracts the archive entry by entry to disk, so 1.7 GB of CSV never sits in memory.
- supercronic: the scheduler, the same pin as the backup image; it never starts a second copy of a run that is still going.

## 6. Gotchas

- **A dropped download resumes only with the ETag.** The worker keeps the ETag from the first response's headers and sends `Range` with `If-Range`, so a transfer that breaks midway continues, and an archive republished in between comes back whole. A file that is already complete is not asked for again once its ETag is known, because asking for the rest of it answers 416; a server that sends no ETag gets no resume at all, and the next attempt downloads the whole file.
- **Memory.** A local run over two real archives on 2026-12-06 peaked at 547 MiB with cache under the 1 GB limit. On the server on 2026-12-07 the container's `memory.peak` reached the 1 GB limit during the first run, with no out-of-memory kill (`memory.events`: `oom_kill 0`); the counter includes the disk cache of writing about 2 GB of files, which the kernel drops before it kills anything, and how much of the peak was process memory was not measured. That was with DuckDB capped at 512 MB and 2 threads. The container has no swap (`memswap_limit` equals `mem_limit`), like the backend and frontend, so a run that outgrows it is killed and retried instead of crawling through the server's swap. The later price import will need more and is measured again before it ships.
- **Disk.** The peak is about 2 GB per import in the `prices-work` volume (a 300 MB ZIP, then 1.7 GB of CSV), so a manual run next to a scheduled one needs about 4 GB, plus any crashed run's folder still waiting for cleanup; everything is deleted at the end of the version, and a crashed run's folder goes at the start of the first run 6 hours later.
- **Path-style S3 URLs.** The client sets `forcePathStyle`, which R2 accepts, so the same code works against a local S3 (Adobe S3Mock) for testing without bucket DNS names.
- **A first archive can come before 11:00.** On 2026-12-06 (a Sunday) the first version appeared at 10:13 with 26 of 31 chains; the chains' legal deadline is 11:00 (NN 132/2026), so morning versions can miss chains or hold partial files. On that day Lidl had prices for 63 stores against 116 the day before.

The unit tests cover the version rule, the Zagreb dates, the settings, a resumed download against a local HTTP server, and a whole run over the fixture archive with an in-memory store. They do not talk to R2 itself; the end-to-end run against S3Mock and the real archive was done by hand.

## 7. Future improvements & TODOs

- Step 2 of the plan: import the current prices into a new `prices` schema in Postgres, with its own database login, and write the price changes to R2 as Parquet. Run records and the ledger move to Postgres then.
- `Worker checks` is not a required check in the `dev integration` and `main release` rulesets yet; adding it needs the rulesets changed together.
- Production gets the worker only when it moves to `docker-compose.images.yml` ([#74 Docker builds moved off the VPS](https://github.com/OffCrazyFreak/Disscount/issues/74)); `docker-compose.prod.yml` has no worker.
- The alert push time (next morning, or the same day after the midday version) is decided once a few days of publish times are logged.
