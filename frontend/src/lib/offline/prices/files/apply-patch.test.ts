import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { applyPatch } from "@/lib/offline/prices/files/apply-patch";

// The price worker's test writes this same example (worker/src/offline/format/shared-example.test.ts).
const { patch } = JSON.parse(
  readFileSync(
    new URL("../../../../../../contracts/offline-prices.json", import.meta.url),
    "utf8",
  ),
) as { patch: { old: string; next: string; file: string } };

it("makes today's file from yesterday's and the change", () => {
  const next = applyPatch(
    new TextEncoder().encode(patch.old),
    Uint8Array.from(Buffer.from(patch.file, "base64")),
  );

  expect(new TextDecoder().decode(next)).toBe(patch.next);
});
