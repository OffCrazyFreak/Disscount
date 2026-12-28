import type pg from "pg";

import { log } from "../log.js";

/** Holds one connection while the work also does other things, such as DuckDB queries, between its statements. */
export async function withClient<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let dropped: Error | undefined;

  // A checked-out client has no pool error listener, so a connection dropped between statements would end the process.
  function onError(error: Error) {
    dropped = error;
    log.error("a database connection dropped", { error: String(error) });
  }

  client.on("error", onError);

  try {
    return await work(client);
  } finally {
    client.off("error", onError);
    client.release(dropped);
  }
}
