import type { IChainFiles } from "./archive/inspect.js";
import type { ArchiveVersion } from "./archive/list.js";

const LEDGER_PREFIX = "ledger/v1";

export interface ILedgerEntry {
  date: string;
  updated: string;
  size: number;
  etag: string | null;
  importedAt: string;
  chains: IChainFiles[];
}

// As a UTC instant, so a change in how upstream writes its offset does not make an imported version look new.
function versionId(updated: string): string {
  return new Date(updated).toISOString().replaceAll(":", "");
}

export function ledgerKey(version: Pick<ArchiveVersion, "date" | "updated">) {
  return `${LEDGER_PREFIX}/${version.date}/${versionId(version.updated)}.json`;
}

export function ledgerPrefix(date: string) {
  return `${LEDGER_PREFIX}/${date}/`;
}

// A version is new when the ledger has no entry with its date and updated time.
export function pendingVersions(
  archives: ArchiveVersion[],
  dates: string[],
  ledgerKeys: Set<string>,
): ArchiveVersion[] {
  return archives
    .filter((archive) => dates.includes(archive.date))
    .filter((archive) => !ledgerKeys.has(ledgerKey(archive)))
    .sort((a, b) => a.date.localeCompare(b.date));
}
