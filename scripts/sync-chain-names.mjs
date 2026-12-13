// Copies contracts/chain-names.json into the web app and the price worker, which each build only from their own folder.
// Run from the repository root after editing the contract: node scripts/sync-chain-names.mjs
import { copyFileSync } from "node:fs";

const SOURCE = "contracts/chain-names.json";
const COPIES = [
  "frontend/src/constants/chain-names.json",
  "worker/src/stores/chain-names.json",
];

for (const copy of COPIES) {
  copyFileSync(SOURCE, copy);
  console.log(`${SOURCE} -> ${copy}`);
}
