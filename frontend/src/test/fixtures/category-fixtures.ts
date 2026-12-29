import type { CategoryAisle, CategoryType } from "@/lib/api/types";

export function categoryType(
  id: string,
  slug: string,
  products: number,
): CategoryType {
  return { id, slug, nameHr: slug, nameEn: id, products };
}

/** Bakery with bread and an empty rolls type, and an empty frozen aisle. */
export function categoryAisles(): CategoryAisle[] {
  return [
    {
      ...categoryType("bakery", "pekarski-proizvodi", 30),
      types: [
        categoryType("bread", "kruh", 30),
        categoryType("rolls-pastries-savory", "peciva", 0),
      ],
    },
    { ...categoryType("frozen", "smrznuto", 0), types: [] },
  ];
}
