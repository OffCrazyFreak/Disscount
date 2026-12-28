import { readFileSync, writeFileSync } from "node:fs";

import { expect, it } from "vitest";

import { chainBlock, type IExampleChain } from "../../../test/chain-block.js";

import { encodePrices } from "./encode-prices.js";
import { makePatch } from "./make-patch.js";

const PATH = new URL(
  "../../../../contracts/offline-prices.json",
  import.meta.url,
);

interface IExample {
  chains: IExampleChain[];
  file: string;
  patch: { old: string; next: string; file: string };
}

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

// The web app reads the same example (find-prices.test.ts, apply-patch.test.ts), so a changed layout fails on one side
// until both follow. A layout old phones cannot read needs a new PRICES_FORM; UPDATE_EXAMPLE=1 writes the example anew.
it("writes the example both sides agree on", () => {
  const example = JSON.parse(readFileSync(PATH, "utf8")) as IExample;
  const written: IExample = {
    ...example,
    file: base64(encodePrices(example.chains.map(chainBlock))),
    patch: {
      ...example.patch,
      file: base64(
        makePatch(
          Buffer.from(example.patch.old),
          Buffer.from(example.patch.next),
        ),
      ),
    },
  };

  if (process.env.UPDATE_EXAMPLE) {
    writeFileSync(PATH, `${JSON.stringify(written, null, 2)}\n`);
    return;
  }

  expect(written).toEqual(example);
});
