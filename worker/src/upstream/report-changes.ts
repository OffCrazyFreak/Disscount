import { log } from "../log.js";
import { CHAIN_NAMES } from "../stores/chain-names.js";

import { apiDescription } from "./api-description.js";
import {
  findChangedParts,
  findUnknownChains,
  type IUpstreamChange,
} from "./find-changes.js";
import { readSeen, writeSeen, type Inventory } from "./inventory.js";
import { priceFileColumns, withMissingFiles } from "./price-file-columns.js";

/** Tells the owner; false when it did not get through, so the next import tries again. */
export type SendChanges = (changes: IUpstreamChange[]) => Promise<boolean>;

async function report(
  workDir: string,
  seen: Inventory,
  current: Inventory,
  changes: IUpstreamChange[],
  send: SendChanges,
) {
  for (const { title, sources } of changes) {
    log.warn("upstream changed", { title, sources });
  }

  if (changes.length > 0 && !(await send(changes))) {
    log.warn("upstream changes not sent, trying again at the next import");
    return;
  }

  // A chain missing from today's archive keeps its entry, so its return is not news.
  await writeSeen(workDir, { ...seen, ...current });
}

export async function reportPriceFileChanges(
  workDir: string,
  csvDir: string,
  chains: string[],
  send: SendChanges,
) {
  const seen = await readSeen(workDir);
  const current = withMissingFiles(
    seen,
    await priceFileColumns(csvDir, chains),
  );
  const changes = [
    ...findUnknownChains(seen, current, CHAIN_NAMES),
    ...findChangedParts(seen, current),
  ];

  await report(workDir, seen, current, changes, send);
}

export async function reportApiChanges(workDir: string, send: SendChanges) {
  const seen = await readSeen(workDir);
  const current = await apiDescription();

  await report(workDir, seen, current, findChangedParts(seen, current), send);
}
