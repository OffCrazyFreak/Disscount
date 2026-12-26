import { useState } from "react";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";

import FacetMultiSelect from "@/features/products/components/filters/facet-multi-select";
import { renderWithProviders } from "@/test/render";

beforeAll(() => {
  // jsdom has no layout APIs; the popover and the list ask for these.
  window.matchMedia ??= vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= vi.fn();
});

const AISLES = [
  {
    value: "dairy-eggs",
    name: "Mliječni proizvodi",
    count: 5,
    types: [{ value: "dairy-eggs/milk", name: "Mlijeko", count: 5 }],
  },
  {
    value: "personal-care",
    name: "Higijena i njega",
    count: 2,
    types: [{ value: "personal-care/soap", name: "Sapuni", count: 2 }],
  },
];

function Harness({
  initial = [],
  aisles = AISLES,
}: {
  initial?: string[];
  aisles?: typeof AISLES;
}) {
  const [selected, setSelected] = useState(initial);

  return (
    <FacetMultiSelect
      facet={{
        options: aisles.flatMap((aisle) => [
          aisle.value,
          ...aisle.types.map((type) => type.value),
        ]),
        selected,
        disabled: false,
        aisles,
      }}
      label="Kategorije"
      placeholder="Odaberi kategorije"
      searchPlaceholder="Pretraži kategorije"
      emptyMessage="Nema kategorija"
      onValuesChange={setSelected}
    />
  );
}

async function openList(initial?: string[], aisles?: typeof AISLES) {
  const user = userEvent.setup();
  renderWithProviders(<Harness initial={initial} aisles={aisles} />);
  await user.click(screen.getByRole("combobox", { name: "Kategorije" }));

  return user;
}

describe("CategoryFacetOptions", () => {
  it("opens the aisle with the most matches and unfolds another on its arrow", async () => {
    const user = await openList();

    expect(screen.getByRole("option", { name: /Mlijeko/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Sapuni/ })).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "Prikaži vrste: Higijena i njega" }),
    );

    expect(screen.getByRole("option", { name: /Sapuni/ })).toBeVisible();
  });

  it("finds a type inside a folded aisle and picks it", async () => {
    const user = await openList();

    await user.type(
      screen.getByPlaceholderText("Pretraži kategorije"),
      "sapun",
    );
    await user.click(screen.getByRole("option", { name: /Sapuni/ }));

    // The aisle that holds the pick is open once the search clears.
    expect(screen.getByRole("option", { name: /Sapuni/ })).toBeVisible();
    expect(screen.getByRole("option", { name: /Mlijeko/ })).toBeVisible();
  });

  it("starts with the aisle of a type from a shared link open", async () => {
    await openList(["personal-care/soap"]);

    expect(screen.getByRole("option", { name: /Sapuni/ })).toBeVisible();
  });

  it("keeps the aisle open when its picked type is unticked", async () => {
    const user = await openList(["personal-care/soap"]);

    await user.click(screen.getByRole("option", { name: /Sapuni/ }));

    expect(screen.getByRole("option", { name: /Sapuni/ })).toBeVisible();
  });

  it("does not pass off a type without a name yet as its whole aisle", async () => {
    await openList(["bakery/bread"], []);

    expect(
      screen.getByRole("option", {
        name: "Pekarski proizvodi: odabrana vrsta",
      }),
    ).toBeVisible();
  });

  it("lists a pick that has no counts yet, so it can be removed", async () => {
    const user = await openList(["bakery"], []);

    await user.click(
      screen.getByRole("option", { name: "Pekarski proizvodi" }),
    );

    expect(
      screen.queryByRole("option", { name: "Pekarski proizvodi" }),
    ).toBeNull();
  });
});
