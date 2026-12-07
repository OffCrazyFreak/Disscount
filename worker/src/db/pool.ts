import pg from "pg";

// The standard PG* variables, which the compose files map from WORKER_DB_* (docs/PRICE-WORKER.md). No parallel
// workers: the db container keeps Docker's 64 MB of shared memory, which parallel query plans outgrow.
export function createPool(): pg.Pool {
  return new pg.Pool({
    // One connection holds the run lock (run-lock.ts) while two import.
    max: 3,
    application_name: "pingai-worker",
    options: "-c max_parallel_workers_per_gather=0 -c work_mem=64MB",
  });
}
