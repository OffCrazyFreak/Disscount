import chainNames from "./chain-names.json" with { type: "json" };

// The brand each chain trades under, copied from contracts/chain-names.json by scripts/sync-chain-names.mjs.
export const CHAIN_NAMES: Record<string, string> = chainNames;
