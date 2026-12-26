// Chains close a handful of stores a week; losing a third means the page changed or the parser broke.
const MAX_DROP = 0.3;

// Three runs in a row finding a lower count (three weeks of weekly hours, one weekend of Sunday polls) mean the chain
// really shrank or our matching changed for good.
const ACCEPT_AFTER_REJECTIONS = 3;

export type RunStatus = "accepted" | "rejected" | "failed" | "disabled";

export interface IGateState {
  acceptedCount: number | null;
  rejectedInARow: number;
}

/** So a redesigned page keeps last week's hours instead of wiping the chain, without refusing a real drop forever. */
export function gateRun(count: number, gate: IGateState): RunStatus {
  if (count === 0) return "rejected";

  const dropped =
    gate.acceptedCount !== null && count < gate.acceptedCount * (1 - MAX_DROP);

  if (dropped && gate.rejectedInARow < ACCEPT_AFTER_REJECTIONS - 1)
    return "rejected";

  return "accepted";
}
