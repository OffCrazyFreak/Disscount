// Copies contracts/chain-names.json into the web app and the price worker, which each build only from their own folder.
// Run from the repository root after editing the contract: node scripts/sync-chain-names.mjs
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = "contracts/chain-names.json";
const COPIES = [
  "frontend/src/constants/chain-names.json",
  "worker/src/stores/chain-names.json",
];

// Rewritten in the layout Prettier gives JSON, so the commit hook cannot reformat one copy and leave the others stale.
const text = `${JSON.stringify(JSON.parse(readFileSync(SOURCE, "utf8")), null, 2)}\n`;

for (const file of [SOURCE, ...COPIES]) {
  writeFileSync(file, text);
  console.log(`wrote ${file}`);
}
