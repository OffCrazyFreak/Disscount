import { CHAIN_NAMES } from "../stores/chain-names.js";

import { apiDescription } from "./api-description.js";
import { findChangedParts, findUnknownChains } from "./find-changes.js";
import { readSeen, writeSeen } from "./inventory.js";
import { withMissingFiles } from "./missing-files.js";
import { putInOutbox } from "./outbox.js";
import { priceFileColumns } from "./price-file-columns.js";

const API_CHECK_EVERY_MS = 12 * 60 * 60 * 1000;

/** Puts what the price files gained or lost since the last import into the outbox. */
export async function notePriceFileChanges(
  workDir: string,
  csvDir: string,
  chains: string[],
  now = new Date(),
) {
  const checkedAt = now.toISOString();
  const seen = (await readSeen(workDir, "files")) ?? {
    parts: {},
    missingSince: {},
    checkedAt,
  };
  const current = withMissingFiles(
    seen,
    await priceFileColumns(csvDir, chains),
    now,
  );

  // The outbox first: a run stopped in between tells twice, which Sentry joins, instead of never.
  await putInOutbox(workDir, [
    ...findUnknownChains(seen.parts, current.parts, CHAIN_NAMES),
    ...findChangedParts(seen.parts, current.parts),
  ]);
  await writeSeen(workDir, "files", {
    // A chain missing from today's archive keeps its entry, so its return is not news.
    parts: { ...seen.parts, ...current.parts },
    missingSince: current.missingSince,
    checkedAt,
  });
}

/** Puts what the API's description gained or lost into the outbox, at most twice a day. */
export async function noteApiChanges(workDir: string, now = new Date()) {
  const seen = await readSeen(workDir, "api");

  if (seen && now.getTime() - Date.parse(seen.checkedAt) < API_CHECK_EVERY_MS) {
    return;
  }

  const parts = await apiDescription();

  await putInOutbox(workDir, findChangedParts(seen?.parts ?? {}, parts));
  await writeSeen(workDir, "api", {
    parts,
    missingSince: {},
    checkedAt: now.toISOString(),
  });
}
