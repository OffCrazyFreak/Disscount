import type pg from "pg";

import type { IChainFiles } from "./archive/inspect.js";
import type { ArchiveVersion } from "./archive/list.js";

export interface ILedgerEntry {
  date: string;
  updated: string;
  size: number;
  etag: string | null;
  importedAt: string;
  chains: IChainFiles[];
}

// As a UTC instant, so a change in how upstream writes its offset does not make an imported version look new.
export function versionId(
  version: Pick<ArchiveVersion, "date" | "updated">,
): string {
  return `${version.date}|${new Date(version.updated).toISOString()}`;
}

export async function importedVersions(
  client: pg.Pool | pg.PoolClient,
  dates: string[],
): Promise<Set<string>> {
  const result = await client.query<{ data_date: string; updated: Date }>(
    "SELECT to_char(data_date, 'YYYY-MM-DD') AS data_date, updated FROM prices.archive_version WHERE data_date = ANY($1::date[])",
    [dates],
  );

  return new Set(
    result.rows.map((row) =>
      versionId({ date: row.data_date, updated: row.updated.toISOString() }),
    ),
  );
}

export async function latestImportedVersion(
  client: pg.Pool | pg.PoolClient,
): Promise<string | null> {
  const result = await client.query<{ data_date: string; updated: Date }>(
    `SELECT to_char(data_date, 'YYYY-MM-DD') AS data_date, updated FROM prices.archive_version
     ORDER BY data_date DESC, updated DESC LIMIT 1`,
  );
  const row = result.rows[0];

  return row
    ? versionId({ date: row.data_date, updated: row.updated.toISOString() })
    : null;
}

// A version is new when the ledger has no entry with its date and updated time. A date older than one already
// imported is skipped: its prices would be diffed against a newer day and overwrite it.
export function pendingVersions(
  archives: ArchiveVersion[],
  dates: string[],
  imported: Set<string>,
): ArchiveVersion[] {
  const newestImported = [...imported]
    .map((id) => id.slice(0, id.indexOf("|")))
    .sort()
    .at(-1);

  return archives
    .filter((archive) => dates.includes(archive.date))
    .filter((archive) => !newestImported || archive.date >= newestImported)
    .filter((archive) => !imported.has(versionId(archive)))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function importedDates(
  client: pg.Pool | pg.PoolClient,
): Promise<string[]> {
  const result = await client.query<{ data_date: string }>(
    "SELECT DISTINCT to_char(data_date, 'YYYY-MM-DD') AS data_date FROM prices.archive_version ORDER BY 1",
  );

  return result.rows.map((row) => row.data_date);
}

/** Days upstream published between the first and the newest imported day that never imported, oldest first. */
export function historyGaps(
  archives: ArchiveVersion[],
  imported: string[],
): string[] {
  const first = imported[0];
  const newest = imported.at(-1);
  if (!first || !newest) return [];

  const have = new Set(imported);

  return [...new Set(archives.map((archive) => archive.date))]
    .filter((date) => date > first && date < newest && !have.has(date))
    .sort();
}
