import { describe, expect, it } from "vitest";

import { groupByAisle } from "@/lib/aisles/group-by-aisle";

interface IItem {
  name: string;
  aisle: string | null;
}

const aisleOf = (item: IItem) => item.aisle;

describe("groupByAisle", () => {
  it("groups in the walk order, keeps item order inside a group and puts Ostalo last", () => {
    const groups = groupByAisle<IItem>(
      [
        { name: "Mlijeko", aisle: "dairy-eggs" },
        { name: "Četkice", aisle: null },
        { name: "Kruh", aisle: "bakery" },
        { name: "Jogurt", aisle: "dairy-eggs" },
      ],
      aisleOf,
      ["bakery", "dairy-eggs", "frozen"],
    );

    expect(groups.map((group) => group.aisleId)).toEqual([
      "bakery",
      "dairy-eggs",
      null,
    ]);
    expect(groups[1].items.map((item) => item.name)).toEqual([
      "Mlijeko",
      "Jogurt",
    ]);
  });

  it("files an aisle the order does not know under Ostalo", () => {
    const groups = groupByAisle<IItem>(
      [{ name: "Novo", aisle: "space-food" }],
      aisleOf,
      ["bakery"],
    );

    expect(groups).toEqual([
      { aisleId: null, items: [{ name: "Novo", aisle: "space-food" }] },
    ]);
  });

  it("answers no groups for no items", () => {
    expect(groupByAisle<IItem>([], aisleOf, ["bakery"])).toEqual([]);
  });
});
