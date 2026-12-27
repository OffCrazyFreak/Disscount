import type { IStoreRow } from "../../pin-repository.js";
import { isHoursSourceEnabled } from "../hours-chains.js";
import { hoursSources } from "../hours-sources.js";
import type { IHoursSource } from "../hours-source-types.js";
import type { HoursJob, HoursRepository } from "./hours-repository.js";
import { type IMatchedHours, matchHours } from "./match-hours.js";
import { gateRun } from "./run-gate.js";
import { zagrebClock } from "../zagreb-clock.js";
import { storeKey } from "../../store-key.js";
import { log } from "../../../log.js";

async function saveMatched(
  repository: HoursRepository,
  job: HoursJob,
  matched: IMatchedHours[],
  isOverlayDay: (date: string) => boolean,
): Promise<void> {
  const now = new Date();
  // Only dates still ahead: an announcement for a day already past is history, never withdrawn.
  const today = zagrebClock(now).date;
  // Only a source that says it read every announcement (Eurospin's full Sunday list) proves an absent date was withdrawn;
  // other parsers drop a day they cannot read, which looks the same.
  const vouched = matched.every(
    ({ record }) => record.hours.datesComplete === true,
  );
  const announced = [
    ...new Set(
      matched.flatMap(({ record }) =>
        record.hours.dated
          .map((day) => day.date)
          .filter((date) => isOverlayDay(date) && date >= today),
      ),
    ),
  ];

  for (const { chain, code, record } of matched) {
    if (job === "template") {
      await repository.saveStoreHours(
        { chain, code },
        record.hours,
        "chain",
        record.pageUrl ?? null,
        now,
      );
    } else {
      const days = record.hours.dated.filter((day) => isOverlayDay(day.date));

      await repository.saveOverlay(
        { chain, code },
        days,
        vouched ? announced : [],
        now,
      );
    }
  }
}

async function runSource(
  repository: HoursRepository,
  job: HoursJob,
  source: IHoursSource,
  stores: IStoreRow[],
  isOverlayDay: (date: string) => boolean,
  signal: AbortSignal,
): Promise<IMatchedHours[]> {
  const codes = new Set(
    stores
      .filter((store) => store.chain === source.chain)
      .map((store) => store.code),
  );
  const records = await source.fetchHours(signal, codes);
  const matched = matchHours(source.chain, records, stores);
  const status = gateRun(
    matched.length,
    await repository.readGate(job, source.chain),
  );

  if (status === "accepted")
    await saveMatched(repository, job, matched, isOverlayDay);
  else
    log.warn("store hours rejected", {
      job,
      chain: source.chain,
      stores: matched.length,
    });

  await repository.recordRun(job, source.chain, status, matched.length);

  return status === "accepted" ? matched : [];
}

/** A chain failing the gate keeps its old data. */
export async function runChainSources(
  repository: HoursRepository,
  job: HoursJob,
  stores: IStoreRow[],
  isOverlayDay: (date: string) => boolean,
  signal: AbortSignal,
): Promise<Set<string>> {
  const covered = new Set<string>();

  for (const source of hoursSources) {
    if (job === "overlay" && source.templateOnly) continue;
    if (!isHoursSourceEnabled(source.chain, "chain")) {
      await repository.recordRun(job, source.chain, "disabled", null);
      continue;
    }

    try {
      const matched = await runSource(
        repository,
        job,
        source,
        stores,
        isOverlayDay,
        signal,
      );

      for (const { chain, code } of matched) covered.add(storeKey(chain, code));
    } catch (error) {
      log.warn("store hours source failed", {
        job,
        chain: source.chain,
        error: String(error),
      });
      await repository.recordRun(
        job,
        source.chain,
        "failed",
        null,
        String(error),
      );
    }
  }

  return covered;
}
