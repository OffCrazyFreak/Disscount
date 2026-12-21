import pg from "pg";

// The standard PG* variables, which the compose files map from WORKER_DB_* (docs/PRICE-WORKER.md). No parallel
// workers: the db container keeps Docker's 64 MB of shared memory, which parallel query plans outgrow.
export function createPool(statementTimeout?: string): pg.Pool {
  const limits = statementTimeout
    ? ` -c statement_timeout=${statementTimeout}`
    : "";

  return new pg.Pool({
    // One connection holds the run lock (run-lock.ts) while two import.
    max: 3,
    application_name: "pingai-worker",
    // The 10-second check ends a removed container's query, which once held locks that blocked a deploy (2026-12-21).
    options: `-c max_parallel_workers_per_gather=0 -c work_mem=64MB -c client_connection_check_interval=10s${limits}`,
  });
}
