import { log } from "../log.js";
import { CHAIN_NAMES } from "../stores/chain-names.js";

import { apiDescription } from "./api-description.js";
import {
  findChangedParts,
  findUnknownChains,
  type IUpstreamChange,
} from "./find-changes.js";
import { readSeen, writeSeen, type Inventory } from "./inventory.js";
import { priceFileColumns } from "./price-file-columns.js";

/** Tells the owner; false when it did not get through, so the next import tries again. */
export type SendChanges = (changes: IUpstreamChange[]) => Promise<boolean>;

async function report(
  workDir: string,
  current: Inventory,
  find: (seen: Inventory) => IUpstreamChange[],
  send: SendChanges,
) {
  const seen = await readSeen(workDir);
  const changes = find(seen);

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
  const current = await priceFileColumns(csvDir, chains);

  await report(
    workDir,
    current,
    (seen) => [
      ...findUnknownChains(seen, current, CHAIN_NAMES),
      ...findChangedParts(seen, current),
    ],
    send,
  );
}

export async function reportApiChanges(workDir: string, send: SendChanges) {
  const current = await apiDescription();

  await report(
    workDir,
    current,
    (seen) => findChangedParts(seen, current),
    send,
  );
}
