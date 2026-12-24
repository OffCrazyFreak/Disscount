import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { weeklyEmailSchema } from "@/lib/weekly-email/sending/request-schema";

// The worker sends the same example (worker/src/weekly-email/hand-over.test.ts), so both follow a change together.
const { request } = JSON.parse(
  readFileSync(
    new URL("../../../../../contracts/weekly-email.json", import.meta.url),
    "utf8",
  ),
);

it("reads what the worker hands over", () => {
  expect(weeklyEmailSchema.parse(request)).toMatchObject({
    userId: request.userId,
    offers: [{ productKey: "3850102101017" }, { sizeUnit: null }],
    cards: request.cards,
  });
});
