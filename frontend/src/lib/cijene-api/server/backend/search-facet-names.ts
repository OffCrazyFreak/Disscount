import "server-only";

import type { AppLocale } from "@/i18n/locales";
import { loadMessages } from "@/i18n/load-messages";
import type { SearchFacets } from "@/lib/api/schemas";
import type {
  AisleOption,
  ProductSearchFacets,
} from "@/lib/cijene-api/schemas";
import {
  aisleOfValue,
  isTypeValue,
  typeValue,
} from "@/lib/cijene-api/utils/category-values";

type Names = Record<string, string | undefined>;

function byCount(a: { count: number }, b: { count: number }) {
  return b.count - a.count;
}

/** Named here because browsers never load the 294 type names; an id the app has no name for yet is left out. */
export async function toShownFacets(
  facets: SearchFacets,
  picked: string[],
  locale: AppLocale,
): Promise<ProductSearchFacets> {
  const messages = await loadMessages(locale);
  const aisleNames = messages.aisles as Names;
  const typeNames = (messages.categories as { types: Names }).types;
  const aisles = new Map<string, AisleOption>();

  function addAisle(id: string, count: number) {
    const name = Object.hasOwn(aisleNames, id) ? aisleNames[id] : undefined;
    if (name && !aisles.has(id)) {
      aisles.set(id, { value: id, name, count, types: [] });
    }

    return aisles.get(id);
  }

  function addType(aisle: AisleOption | undefined, id: string, count: number) {
    const name = Object.hasOwn(typeNames, id) ? typeNames[id] : undefined;
    if (!aisle || !name) return;

    const value = typeValue(aisle.value, id);
    if (aisle.types.some((type) => type.value === value)) return;

    aisle.types.push({ value, name, count });
  }

  for (const aisle of facets.aisles) {
    const option = addAisle(aisle.id, aisle.count);
    aisle.types.forEach((type) => addType(option, type.id, type.count));
  }

  // A pick this search has no match for keeps its name, so it can still be read and removed.
  for (const value of picked) {
    const option = addAisle(aisleOfValue(value), 0);
    if (isTypeValue(value)) {
      addType(option, value.slice(aisleOfValue(value).length + 1), 0);
    }
  }

  return {
    aisles: [...aisles.values()]
      .map((aisle) => ({ ...aisle, types: aisle.types.sort(byCount) }))
      .sort(byCount),
    brands: facets.brands,
  };
}
