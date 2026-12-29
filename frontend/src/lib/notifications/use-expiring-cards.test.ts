import { describe, expect, it } from "vitest";

import { withDaysLeft } from "@/lib/notifications/use-expiring-cards";
import { expiringCard } from "@/test/fixtures/bell-fixtures";

describe("withDaysLeft", () => {
  it("counts days in Croatia and leaves out a card whose last day has passed", () => {
    const cards = [
      expiringCard("jucer", "2026-12-24"),
      expiringCard("danas", "2026-12-25"),
      expiringCard("tjedan", "2027-01-01"),
    ];
    // Half past midnight in Zagreb, while UTC still has the day before.
    const now = new Date("2026-12-24T23:30:00Z");

    expect(
      withDaysLeft(cards, now).map((card) => [card.cardName, card.daysLeft]),
    ).toEqual([
      ["danas", 0],
      ["tjedan", 7],
    ]);
  });
});
